using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>All controls stay in the shop's existing screen band. Only the display case is spatial.</summary>
    public sealed class TvShopPanel : IDisposable
    {
        readonly RawImage paper;
        readonly GameObject header, ticket, footer;
        readonly Button enter, previous, next, buy;
        readonly Text name, detail, inventory, purchase;
        readonly Action refresh;
        readonly Action<string> order;
        readonly Shader shader;
        TvShopKiosk kiosk;
        string selected, pressed, phase;
        int price, pressedPrice;
        bool waiting;

        public bool Open { get; private set; }
        public bool Available => shader != null && (!Application.isPlaying || shader.isSupported);
        public string Selected => selected;

        public TvShopPanel(Transform panel, Action refresh, Action<string> order)
        {
            this.refresh = refresh;
            this.order = order;
            shader = Resources.Load<Shader>("HauntTvKiosk");
            paper = panel.GetComponent<RawImage>();
            var typed = Resources.Load<Font>("Form/Typewriter");
            enter = BagController.Key(panel, "3D SHOP", .72f, .81f, .97f, .9f, () =>
            {
                if (!enter.gameObject.activeInHierarchy || !Available) return;
                Open = true;
                refresh();
            });
            // Keep tabs, timer and the host's skip button on paper when the catalogue lifts.
            header = PlayerCard.Box(panel, "Shop tabs backing", new Color(.94f,.88f,.74f), 0,.9f,1,1).gameObject;
            footer = PlayerCard.Box(panel, "Skip backing", new Color(.94f,.88f,.74f), .11f,.008f,.89f,.118f).gameObject;
            header.transform.SetAsFirstSibling();
            footer.transform.SetAsFirstSibling();
            var root = PlayerCard.Box(panel, "Apothecary", new Color(.092f,.055f,.08f,.97f), 0,.5f,1,.9f);
            ticket = root.gameObject;
            Color gold = new Color(1,.8f,.48f);
            name = BadgeEditor.Words(root, "Item", "", 40, typed, gold, .15f,.72f,.85f,.98f);
            detail = BadgeEditor.Words(root, "Use", "", 31, typed, Color.white, .15f,.36f,.85f,.72f);
            inventory = BadgeEditor.Words(root, "Purse", "", 29, typed, gold, .28f,.035f,.57f,.345f);
            name.supportRichText = detail.supportRichText = false;
            previous = Key(root, "PREV", .018f,.4f,.14f,.95f, () => Step(-1));
            next = Key(root, "NEXT", .86f,.4f,.982f,.95f, () => Step(1));
            Key(root, "2D SHOP", .02f,.045f,.27f,.33f, () => { Close(); refresh(); });
            buy = Key(root, "BUY", .59f,.045f,.98f,.33f, Buy);
            purchase = buy.GetComponentInChildren<Text>();
            // A pointer can span a price update or a second finger paging to another item.
            var press = new EventTrigger.Entry { eventID = EventTriggerType.PointerDown };
            press.callback.AddListener(_ => { pressed = buy.interactable ? selected : null; pressedPrice = price; });
            buy.gameObject.AddComponent<EventTrigger>().triggers.Add(press);
            enter.gameObject.SetActive(false);
            Close();
        }

        static Button Key(Transform parent, string text, float x0, float y0, float x1, float y1, UnityEngine.Events.UnityAction action)
        {
            Button b = BagController.Key(parent, text, x0,y0,x1,y1, action);
            b.targetGraphic = b.GetComponent<Image>();
            b.targetGraphic.color = b.GetComponentInChildren<Text>().color = new Color(1,.88f,.65f);
            return b;
        }

        BreatherShopView view;

        int Index()
        {
            for (int i = 0; i < view.catalog.Count; i++)
                if (view.catalog[i].id == selected) return i;
            return 0;
        }

        void Step(int direction)
        {
            if (!Open || view == null) return;
            selected = view.catalog[(Index() + direction + view.catalog.Count) % view.catalog.Count].id;
            pressed = null;
            Paint();
        }

        void Buy()
        {
            if (!Open || !buy.interactable || pressed == null || pressed != selected || pressedPrice != price) return;
            pressed = null;
            order(selected);
        }

        public bool Matches(BreatherShopView state, string id)
        {
            if (!Open || state == null || phase != state.phase || id != selected) return false;
            foreach (var item in state.catalog)
                if (item.id == id) return price == BreatherShopLogic.PriceOf(state, item);
            return false;
        }

        public void Close()
        {
            Open = false;
            kiosk?.Hide();
            ticket.SetActive(false);
            header.SetActive(false);
            footer.SetActive(false);
            paper.color = Color.white;
            phase = pressed = selected = null;
            view = null;
        }

        public void Show(BreatherShopView state, bool canEnter, bool showSkip, bool pending = false)
        {
            bool available = canEnter && Available && state.catalog.Count > 0;
            if (Open && (!available || phase != null && phase != state.phase)) Close();
            enter.gameObject.SetActive(available && !Open);
            if (!Open) return;
            phase = state.phase;
            view = state;
            waiting = pending;
            paper.color = Color.clear; // retain the raycast shield
            ticket.SetActive(true);
            header.SetActive(true);
            footer.SetActive(showSkip);
            Paint();
        }

        void Paint()
        {
            int i = Index();
            var item = view.catalog[i];
            int count = view.catalog.Count;
            selected = item.id;
            price = BreatherShopLogic.PriceOf(view, item);
            if (pressed != selected || pressedPrice != price) pressed = null;
            previous.interactable = next.interactable = count > 1;
            name.text = (i+1) + "/" + count + "   " + item.name;
            detail.text = (item.uses > 1 ? item.uses + " uses. " : "") + item.effect;
            int cap = view.bag?.slots ?? BreatherShopLogic.ResolveCapacity(view.professionId, view.professions);
            int used = view.bag?.items.Count ?? view.ownedItems.Count;
            inventory.text = view.coins + " coins\nBag " + used + "/" + cap;
            buy.interactable = BreatherShopLogic.CanBuy(view, selected, out string reason) && !waiting;
            purchase.text = waiting ? "WAIT" : buy.interactable ? "BUY  " + price + " coins" :
                reason == "BAG_FULL" ? "BAG FULL" : reason == "INSUFFICIENT_COINS" ? "NEED " + price + " coins" : "CLOSED";
        }

        public void Place(Matrix4x4 target)
        {
            if (!Open || view == null) return;
            if (kiosk == null) kiosk = new TvShopKiosk(shader);
            kiosk.Place(target, view.catalog[Index()].sourceId);
        }

        public void Dispose() => kiosk?.Dispose();
    }
}
