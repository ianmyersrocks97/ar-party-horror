using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    // Unity sends the joint and contact callbacks to the specific body.
    public sealed class GoreLimbContact : MonoBehaviour
    {
        internal ARLimbDismemberer Owner;
        internal ParticleSystem Spray;
        internal bool Reported;
        internal bool Broken;
        List<ParticleCollisionEvent> contacts;

        void OnCollisionEnter(Collision hit)
        {
            if (Reported || Owner == null || hit.contactCount == 0 ||
                hit.collider.attachedRigidbody != null || hit.gameObject.layer != 2) return;
            var contact = hit.GetContact(0);
            Reported = true;
            Owner.Impact?.Invoke(contact.point, contact.normal);
        }

        void OnParticleCollision(GameObject other)
        {
            if (Reported || Owner == null || !Spray || other.layer != 2 ||
                other.TryGetComponent<GoreLimbContact>(out _)) return;
            contacts ??= new List<ParticleCollisionEvent>(32);
            if (Spray.GetCollisionEvents(other, contacts) == 0) return;
            Reported = true;
            Owner.Impact?.Invoke(contacts[0].intersection,contacts[0].normal);
        }

        void OnJointBreak(float force)
        {
            if (Owner == null || Broken || !Spray || !isActiveAndEnabled) return;
            Broken = true;
            Spray.transform.position = transform.position;
            Spray.Emit(7);
        }
    }
}
