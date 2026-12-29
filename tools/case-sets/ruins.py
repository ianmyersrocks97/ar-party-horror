"""HAUNT: additional hand-staged relics for the floor sets. Dimensions in cm."""
import numpy as np


def distress(tag, tint, rng, add, rod, orb, curve, rgb):
    """Build in the prop author's +Z-forward coordinates, before mirroring."""
    bone, horn, rag, iron = 'd2bd94', '947451', 'a59576', '695f51'
    rust, clot, wood, cable = '9f5634', '71332d', '76503a', '3b3936'
    moss, wax, slate, copper = '69734f', 'ebd3a0', '606874', 'b07d42'
    roll = rng.uniform
    # Match the baker's surface palette for edge wear and specular response.
    surfaces = {slate: 0, wood: 1, horn: 2, bone: 2, wax: 2, iron: 3,
                rust: 3, copper: 3, cable: 3, moss: 4, clot: 4, rag: 5}
    cylinder = rod
    def rod(a,b,r,color):
        cylinder(a,b,r,color,surfaces.get(color,3))

    def tube(path, r, color, sides=6):
        # Transport one profile along a crooked spine. The end radii can differ.
        path = np.array(path, float)
        radii = np.maximum(.35,np.broadcast_to(r, (len(path),)))
        tangents = np.gradient(path, axis=0)
        tangents /= np.linalg.norm(tangents, axis=1)[:, None]
        a = np.eye(3)[np.argmin(abs(tangents[0]))]
        theta = np.arange(sides)[:, None] * (2 * np.pi / sides)
        rings = []
        for p, t, radius in zip(path, tangents, radii):
            b = np.cross(t, a)
            b /= np.linalg.norm(b)
            a = np.cross(b, t)
            rings.append(p + radius*(a*np.cos(theta) + b*np.sin(theta)))
        faces = []
        for u, v in zip(rings, rings[1:]):
            for i in range(sides):
                faces.extend([[u[i-1], u[i], v[i]], [u[i-1], v[i], v[i-1]]])
        for i in range(2, sides):
            faces.extend([[rings[0][0], rings[0][i], rings[0][i-1]],
                          [rings[-1][0], rings[-1][i-1], rings[-1][i]]])
        add(np.array(faces), rgb(color), surfaces.get(color, 4))

    def bind(x, y, z, radius, color=rag, turns=3):
        angles = np.linspace(0, turns * np.pi * 2, turns*10+1)
        tube([(x + radius*np.sin(t), y + t*.19, z + radius*np.cos(t))
              for t in angles], .69, color, 4)

    def post(x, z, h, color=wood, wrap=rag):
        tube([(x, 0, z), (x, h-5, z), (x-.7, h, z)], [3.1, 2.6, .22], color, 5)
        for dx in (-1.7, 1.6):
            tube([(x+dx, h-7, z), (x+dx*1.6, h+roll(-4,2), z+.5)], [1,.13], horn, 4)
        if wrap:
            bind(x, h-10, z, 2.45, wrap)

    def swag(a, b, sag, color, r=.65, teeth=0):
        def point(t):
            return (1-t)*np.array(a)+t*np.array(b)-[0,4*t*(1-t)*sag,0]
        tube([point(t) for t in np.linspace(0,1,17)], r, color)
        for t in np.linspace(.125,.875,teeth):
            p = point(t)
            length = roll(4,10)
            tube([p, p+[.3,-length*.6,.8], p+[-1,-length,1]], [1.25,.93,.12], bone, 5)

    def shroud(x, y, z, w, length, color):
        # Wind-curled double-sided strips with a frayed, unequal bottom edge.
        for i in range(8):
            u = x + w*(i/8-.5)
            d = length * roll(.52,1)
            prev = None
            strip = []
            for j in range(5):
                t = j*.25
                left = np.array([u + 1.5*t*np.sin(5*t), y-d*t, z+1.1*np.sin(i+5*t)*t])
                right = left + [w*.125*(1-.84*t**6), 0, .7*np.sin(i+t)]
                if prev is not None:
                    a,b = prev
                    strip.extend([[a,left,right], [a,right,b]])
                prev = left,right
            arr = np.array(strip)
            add(np.concatenate([arr,arr[:,::-1]]), rgb(color)*roll(.68,1.1), 5)

    def rack(x,z,h,w,color=rag):
        post(x,z,h)
        rod((x-w*.5,h-7,z),(x+w*.5,h-7,z),1.35,wood)
        shroud(x,h-7,z+.72,w-1,h-10,color)

    def root(x,z,dx,dz,reach,color):
        # Exposed roots split into two crooked fingers just above flagstone level.
        mid = np.array([x+dx*.58,3,z+dz*.55])
        tip = np.array([x+dx,1,z+dz])
        tube([(x,0,z), (x-1,reach*.45,z), (x+dx*.18,reach,z+dz*.26),
              (x+dx*.27,reach*.64,z+dz*.42), mid,tip], [2.8,2.3,1.9,1.45,.95,.18],color)
        tube([mid,mid+[dx*.15,-.7,-dz*.1],tip+[0,0,-dz*.35]], [.74,.49,.12],color,4)

    def claw(x,z,h,dx,color=bone):
        tube([(x,0,z), (x,h*.32,z), (x+dx*.2,h*.7,z+.4),
              (x+dx*.52,h*.91,z+1.3), (x+dx,h,z+2)],
             [h*.13,h*.12,h*.086,h*.05,.14],color,7)

    def spill(x,z,r,color):
        # Wide, fluted patches of congealed wax, rot or mineral scale.
        for i in range(12):
            a = i*np.pi/6
            dx,dz = np.sin(a),np.cos(a)
            end = r*roll(.5,1.12)
            tube([(x,1,z),(x+dx*r*.4,1.35,z+dz*r*.23),
                  (x+dx*end,1.12,z+dz*end*.55)], [1.52,1.1,.2],color,5)

    def stump(x,z,h):
        tube([(x,0,z),(x,h,z)],[2.55,2.1],wax,8)
        rod((x,h,z),(x-.28,h+1.4,z),.22,cable)
        for i in range(5):
            a = i*1.26
            u,v = x+2*np.cos(a),z+2*np.sin(a)
            tube([(u,h,z+1.8*np.sin(a)),(u,h-1,v),(u,roll(1,h-2),v)],
                 [.83,.6,.35], rag if i%2 else wax,5)

    def pipe(x,z,h,dx):
        # A rusted, severed elbow with a sleeve and blackened mouth.
        tube([(x,0,z),(x,h-5,z),(x+dx*.25,h-1,z),(x+dx*.5,h,z),(x+dx,h,z)],
             2.8,iron,9)
        rod((x,h*.28,z),(x,h*.28+2,z),3.65,rust)
        end = x+dx
        s = np.sign(dx)
        rod((end-2*s,h,z),(end,h,z),3.5,rust)
        rod((end,h,z),(end+s*.15,h,z),2.55,'211c1c')

    def fungal(x,z,h):
        for i in range(6):
            a = i*2.4
            dx,dz = 4*np.cos(a),3*np.sin(a)
            y = h*roll(.36,1)
            tube([(x+dx,0,z+dz),(x+dx*.66,y*.55,z+dz),(x+dx*1.6,y,z+dz*1.5)],
                 [1.32,.8,.6],moss,5)
            orb([x+dx*1.6,y,z+dz*1.5], [2.45,1.25,1.93],tint)

    def brier(x,z,h,dx):
        line = np.array([(x+dx*t+1.5*np.sin(9*t),h*t,z+2*np.sin(6*t)) for t in np.linspace(0,1,12)])
        tube(line,np.linspace(2.35,.18,12),wood)
        for i,p in enumerate(line[2:-1]):
            d = (1 if i%2 else -1)*roll(3.8,7)
            tube([p, p+[d*.64,2,1],p+[d,6,1.5]],[1.23,.8,.13],horn,5)

    if tag == 'minotaur':
        # Offerings strung between snapped posts beneath the horns.
        for x in (-32,32):
            post(x,4,37)
        swag((-32,29,4),(32,29,4),11,clot,.78,11)
        spill(-19,14,10,clot)
    elif tag == 'dracula':
        # An abandoned attempt to barricade the open casket.
        for x,z,h in [(36,-4,47),(29,-10,37),(-36,-9,53)]:
            post(x,z,h,wood,clot)
        rod((-36,36,-9),(36,23,-4),1.65,wood)
        spill(20,11,12,wax)
        stump(32,11,14)
        stump(27,14,7)
    elif tag == 'queen':
        # The clutch has ruptured its containment lines.
        pipe(-36,-4,49,12)
        swag((-24,49,-4),(21,1,13),6,clot,1.44)
        for j in range(4):
            root(26-j*4,7,-17-j*5,10,17+j*4,clot if j%2 else horn)
        fungal(-31,10,15)
    elif tag == 'talos':
        # Broken bronze ribs on either side of the forge.
        for s in (-1,1):
            for i in range(4):
                claw(s*(37-i*2),-10+i*7,46-i*8,-s*(16-i),copper)
        bind(17,40,-3,10.4,iron)
    elif tag == 'golem':
        # Clay split around an exposed wicker armature.
        for j in range(4):
            brier(-34+j*7,-10,51-j*4,3)
        post(36,0,33,iron,horn)
    elif tag == 'drowned':
        # Salt-stained strips of fishing net snagged on a piling.
        rack(27,-10,53,28,'76817a')
        post(-36,1,43)
        swag((-36,35,1),(27,45,-10),24,rag)
        for i in range(4):
            root(-29+i*4,0,16,14,24-i*3,moss)
    elif tag == 'clown':
        # A strip of rotting striped curtain beside the empty chair.
        post(-33,-10,68)
        rod((-39,60,-10),(-13,60,-10),1,iron)
        for j in range(4):
            shroud(-35+6*j,60,-9,6,roll(33,54),clot if j%2 else rag)
        spill(-14,13,10,clot)
    elif tag == 'werewolf':
        for i in range(4):
            claw(34-i*5,6+i*2,30-i*3,-10,bone)
        for j in range(3):
            root(-20,-5,-19+j*10,16,10+j*2,wood)
    elif tag == 'cerberus':
        # Three drooping collars tethered to gate posts.
        for i in range(4):
            post(-36+i*24,0,46 if i in (0,3) else 39,iron,rust)
        for i in range(3):
            x=-36+i*24
            swag((x,38 if not i else 31,0),(x+24,38 if i==2 else 31,0),8,iron,1,4)
    elif tag == 'fairy':
        brier(32,1,53,2)
        brier(-24,1,46,-3)
        swag((-24,29,1),(33,42,1),6,moss,.6,7)
        fungal(-22,11,13)
    elif tag == 'demon':
        brier(34,-8,58,-10)
        spill(-1,8,14,wax)
        for i in range(4):
            stump(-16+i*5,14,roll(6,19))
    elif tag == 'troll':
        # A toll demanded in teeth.
        post(-22,4,37)
        post(19,4,48)
        swag((-22,29,4),(19,40,4),10,rust,1,7)
        root(33,-5,-12,18,21,moss)
    elif tag == 'guardian':
        for s in (-1,1):
            rack(30*s,1,56,19,'605043')
            claw(20*s,11,17,-s*6,copper)
    elif tag == 'flood':
        pipe(-26,-9,53,15)
        pipe(-14,1,23,13)
        for i in range(3):
            x = -11+i*.4
            tube([(x,52,-9),(x,45,-7),(x-2,roll(27,42),-5)],[.9,.75,.13],moss)
        spill(-13,9,13,'50736f')
    elif tag == 'brute':
        # A rib fan breaking through the earth beside a broken grave.
        for i in range(6):
            claw(-35+i*4,-12+i*4,43-i*4,15-i,horn if i%2 else bone)
        brier(34,-9,47,-4)
        spill(18,14,10,clot)
    elif tag == 'sage':
        rack(27,-6,59,29,rag)
        brier(-37,-9,46,6)
        for j in range(3):
            stump(-13+j*5,9,roll(7,16))
        spill(-7,10,12,wax)
    elif tag == 'llorona':
        # A torn pale veil on the riverside drying line.
        for x in (-25,30):
            post(x,-13,51,wood,moss)
        swag((-25,43,-13),(30,43,-13),5,rag)
        rod((5,38,-13),(30,38,-13),.85,wood)
        shroud(18,38,-12.6,23,32,'c4c9b2')
        root(34,1,-23,15,16,moss)
    elif tag == 'leviathan':
        for s in (-1,1):
            for j in range(5):
                claw(s*(13+4*j),14-j*6,20+j*8,-s*(6+j*2),bone)
    elif tag == 'hunter':
        # Rotting hides pegged out on either side of the rack.
        rack(-31,-8,52,20,clot)
        rack(34,-11,39,17,horn)
        spill(-15,13,9,clot)
    elif tag == 'darkness':
        # Guttering tallow gathered in a thick bank.
        spill(12,10,14,wax)
        for j in range(8):
            stump(-1+j*5,12 if j%2 else 6,roll(9,32))
        brier(-32,-6,56,3)
    elif tag == 'pharaoh':
        rack(-30,-12,58,23,'ab8e5a')
        for j in range(3):
            bind(28,17+j*10,-3,8.0,copper,2)
        for s in (-1,1):
            claw(34*s,8,22,-s*12,copper)
    elif tag == 'mech':
        # Split hydraulics and a bank of unspooled cables.
        pipe(35,-8,55,-14)
        for i in range(5):
            p = [(21,55,-8),(20+i,48,-6),(28+i,33,4),(31-i,7,9),
                 (27-i*7,2,13+i),(10-i*9,1,14)]
            tube(p,.65+i*.13,(copper,iron,cable,rust,cable)[i])
        spill(18,11,13,cable)
    elif tag == 'hanged':
        # The last fibres of the severed cord.
        for j in range(8):
            tube([(1,50,0),(1,47,.2),(roll(-4,5),roll(38,45),roll(-2,2))],
                 [.38,.38,.12],rag)
        brier(34,-6,43,-3)
        root(26,0,-22,14,15,wood)
        spill(-6,9,12,clot)
    elif tag == 'kraken':
        # A broken mast still towing a scrap of sail.
        rack(-12,-11,67,35,'998869')
        post(24,-12,45)
        swag((-12,60,-11),(24,37,-12),10,rag)
        root(-26,2,21,14,17,'725969')
    elif tag == 'shoggoth':
        fungal(-14,-8,37)
        fungal(10,-5,52)
        for i in range(5):
            root(26,0,-18-6*i,16,12+i*4,moss)
    elif tag == 'camazotz':
        # Hooked limestone spires reaching above the lantern.
        for i in range(7):
            claw(34-i*5,-11+2*i,roll(22,59),-6,horn if i%2 else slate)
        fungal(-26,8,18)
    elif tag == 'moult':
        # Another exoskeleton arching out of the split skin.
        for i in range(5):
            claw(34-i*4,-11+i*4,48-i*6,-15,bone)
            claw(-31+i*4,-11+i*4,39-i*4,10,horn)
    elif tag == 'star-spawn':
        for s in (-1,1):
            for i in range(3):
                brier(s*(32-i*6),-9+i*9,43-i*9,s*2)
        spill(0,11,14,'69547b')
    elif tag == 'lamp':
        for s in (-1,1):
            post(s*32,-10,53,iron,copper)
            for i in range(3):
                stump(s*(21+i*6),12,roll(7,17))
        swag((-32,45,-10),(32,45,-10),14,copper,.8,9)
    elif tag == 'deep-one':
        rack(10,-9,57,25,'5d7568')
        fungal(-20,9,31)
        for j in range(3):
            root(11-j*4,-7,16,19,24-j*5,moss)
    elif tag == 'mimic':
        # Two cables terminating in identical bone tips.
        for s in (-1,1):
            pipe(36*s,-9,33,-14*s)
            tube([(22*s,33,-9),(18*s,31,-8),(15*s,23,7),(22*s,13,13),(25*s,3,14)],1.34,cable)
            claw(s*25,14,11,-s*6)
        spill(0,12,11,cable)
    elif tag == 'spitter':
        pipe(-32,-7,46,10)
        fungal(-18,-5,31)
        spill(21,11,14,'8b8b47')
        for j in range(3):
            root(19+j*4,2,-13,14,24-j*5,'adb174')
    elif tag == 'crimson-jack':
        brier(-34,-9,61,2)
        brier(34,-9,44,-2)
        for i in range(3):
            root(14+i*4,1,-32+i*6,14,9+i*2,'816036')
        spill(-24,10,12,clot)
    elif tag == 'scarecrow':
        post(-18,-8,58)
        post(32,-9,62)
        swag((-18,50,-8),(32,54,-9),6,'b99158',.85,8)
        rod((10,46,-9),(32,46,-9),1.1,wood)
        shroud(21,46,-8,20,28,'754334')
    else:
        raise ValueError('Missing relic treatment: ' + tag)
