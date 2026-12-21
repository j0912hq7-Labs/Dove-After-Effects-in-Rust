# coding: utf-8
"""Dove. Procedural confectionery, photographed in Cycles. Run with a standalone bpy environment."""
import sys, os, math, random, argparse
from pathlib import Path
from math import sin,cos,sqrt,exp,pi,atan2
import bpy
from mathutils import Vector, Euler, Matrix
from mathutils.noise import noise_vector, noise
R=random.Random(794158)
OPEN_GATE=False
def create_object(name, data=None, loc=(0,0,0), parent=None):
    o=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o);o.parent=parent;o.location=loc
    return o
def mesh(name,verts,faces,mat,loc=(0,0,0),parent=None,sm=True):
    m=bpy.data.meshes.new(name);m.from_pydata(verts,[],faces);m.update();m.materials.append(mat)
    o=create_object(name,m,loc,parent)
    if sm: m.polygons.foreach_set("use_smooth",[True]*len(m.polygons))
    return o
def v3(p):return Vector(p)
def grid(name,fn,u,n,mat,loc=(0,0,0),parent=None,loop=False):
    verts=[fn(i/u,j/n) for j in range(n+1) for i in range(u+1-int(loop))]
    stride=u+1-int(loop);faces=[]
    for j in range(n):
        for i in range(u):
            k=j*stride+i;kp=j*stride+(i+1)%stride
            faces.append((k,kp,kp+stride,k+stride))
    return mesh(name,verts,faces,mat,loc,parent)
def rgb(s):
    return tuple((v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for v in [int(s[i:i+2],16)/255 for i in (0,2,4)])+(1,)
def mat(name,c,r=.36,coat=0,metal=0,grain=0,scale=170,tone=None,sss=0,spec=.45):
    m=bpy.data.materials.new(name);m.use_nodes=True;g=m.node_tree;bs=g.nodes.get('Principled BSDF')
    def put(k,v):bs.inputs[k].default_value=v
    put('Base Color',rgb(c));put('Roughness',r);put('Metallic',metal)
    put('Specular IOR Level',spec)
    put('Coat Weight',coat);put('Coat Roughness',r*.73)
    if sss:put('Subsurface Weight',sss);put('Subsurface Scale',.040)
    def tex(sc):
        n=g.nodes.new("ShaderNodeTexNoise");n.inputs['Scale'].default_value=sc;n.inputs['Detail'].default_value=3.
        co=g.nodes.new('ShaderNodeTexCoord');g.links.new(co.outputs['Object'],n.inputs['Vector']);return n
    if grain:
        n=tex(scale);b=g.nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=grain;b.inputs['Distance'].default_value=.003
        g.links.new(n.outputs['Fac'],b.inputs['Height']);g.links.new(b.outputs['Normal'],bs.inputs['Normal'])
    if tone:
        n=tex(tone[1]);ramp=g.nodes.new("ShaderNodeValToRGB");lr=ramp.color_ramp.elements
        lr[0].position=.26;lr[1].position=.78;lr[0].color=rgb(c);lr[1].color=rgb(tone[0])
        g.links.new(n.outputs['Fac'],ramp.inputs['Fac']);g.links.new(ramp.outputs[0],bs.inputs['Base Color'])
    return m
def sphere(name,center,size,material,parent=None,rot=(0,0,0),n=18):
    def fn(u,v):
        a=pi*(v-.5)*.999996;b=u*2*pi
        return size[0]*cos(a)*cos(b),size[1]*cos(a)*sin(b),size[2]*sin(a)
    o=grid(name,fn,n*2,n,material,center,parent,True)
    o.rotation_euler=rot
    return o
def strand(name,items,diam,material,parent=None,close=False,res=4):
    c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.bevel_depth=diam/2;c.bevel_resolution=res;c.use_fill_caps=True
    s=c.splines.new('POLY');s.points.add(len(items)-1)
    for p,it in zip(s.points,items):
        p.co=(*it[:3],1)
        if len(it)>3:p.radius=it[3]
    s.use_cyclic_u=close;c.materials.append(material)
    return create_object(name,c,parent=parent)
def soften(o,v=.02,n=4):
    m=o.modifiers.new('Rolled edge','BEVEL');m.width=v;m.segments=n
    m.harden_normals=True;m.use_clamp_overlap=True
    m=o.modifiers.new('Soft normals','WEIGHTED_NORMAL');m.keep_sharp=True
    return o
def sculpt(name,rings,mat,loc=(0,0,0),parent=None):
    n=len(rings[0]);verts=[v for layer in rings for v in layer]
    faces=[tuple(range(n-1,-1,-1))]
    for j in range(len(rings)-1):
        for i in range(n):
            k=j*n+i;l=j*n+(i+1)%n
            faces.append((k,l,l+n,k+n))
    m=(len(rings)-1)*n;faces.append(tuple(range(m,m+n)))
    return mesh(name,verts,faces,mat,loc,parent)
def rr(x,y,z,r,n=10):
    r=min(r,x-.001,y-.001);points=[]
    for j in range(4):
        signX=1 if j in (0,3) else -1;signY=1 if j<2 else -1
        for i in range(n+1):
            a=pi/2*(j+i/n)
            points.append(((x-r)*signX+r*cos(a),(y-r)*signY+r*sin(a),z))
    return points
def tablet(name,w,h,prof,material,loc,parent):
    return sculpt(name,[rr(w/2-i,h/2-i,z,r) for i,z,r in prof],material,loc,parent)
def aim(o,at):o.rotation_euler=(Vector(at)-o.location).to_track_quat('-Z','Y').to_euler()
def area(name,position,at,width,length,watts,color,angle=0):
    l=bpy.data.lights.new(name,'AREA')
    l.shape='RECTANGLE';l.size=width;l.size_y=length;l.energy=watts;l.color=rgb(color)[:3]
    o=create_object(name,l,position)
    aim(o,at)
    if angle:o.rotation_euler.rotate_axis('Z',angle)
    return o
def glow(c,strength):
    m=bpy.data.materials.new('Bokeh');m.use_nodes=True;g=m.node_tree
    e=g.nodes.new("ShaderNodeEmission");e.inputs[0].default_value=rgb(c);e.inputs[1].default_value=strength
    g.links.new(e.outputs[0],g.nodes.get("Material Output").inputs['Surface'])
    return m

def scene_setup(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global scene
    scene=bpy.context.scene;scene.render.engine='CYCLES'
    scene.render.threads_mode='FIXED';scene.render.threads=args.threads
    if args.device!='CPU':
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type=args.device
        prefs.get_devices()
        for d in prefs.devices:d.use=d.type==args.device
        if not any(d.use for d in prefs.devices):raise RuntimeError('no '+args.device)
        scene.cycles.device='GPU'
    scene.render.resolution_x=args.width;scene.render.resolution_y=args.width*9//16;scene.render.resolution_percentage=100
    scene.render.fps=30;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.color_depth='8';scene.render.image_settings.compression=30
    scene.cycles.samples=args.samples;scene.cycles.seed=2026;scene.cycles.use_animated_seed=True
    scene.cycles.max_bounces=5;scene.cycles.diffuse_bounces=2;scene.cycles.glossy_bounces=4
    scene.cycles.sample_clamp_indirect=3;scene.cycles.use_denoising=True;scene.cycles.denoiser='OPENIMAGEDENOISE'
    scene.cycles.use_adaptive_sampling=True;scene.cycles.adaptive_threshold=.012
    scene.render.use_motion_blur=True;scene.render.motion_blur_shutter=.35
    scene.render.use_persistent_data=True
    scene.render.film_transparent=False;scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=0
    scene.world=bpy.data.worlds.new('Chocolaterie');scene.world.use_nodes=True
    scene.world.node_tree.nodes.get('Background').inputs[0].default_value=rgb('ffe6d1')
    scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.17 if args.shot=='A' else .055

def camera(fn,focus,fstop):
    c=bpy.data.cameras.new('Macro prime');cam=create_object('Dolly',c)
    c.sensor_width=54 if OPEN_GATE else 36;c.dof.use_dof=True;c.dof.aperture_fstop=fstop;c.dof.aperture_blades=9;scene.camera=cam
    target=create_object('Focus',loc=focus);c.dof.focus_object=target
    for f in [-2,*range(0,37,3),38]:
        pos,at,lens=fn((f-17.5)/35)
        cam.location=pos;aim(cam,at);c.lens=lens
        cam.keyframe_insert('location',frame=f);cam.keyframe_insert('rotation_euler',frame=f)
        c.keyframe_insert('lens',frame=f)
    return cam
def palette():
    global milk,dark,cream,gold,stamp,cocoa,shard,ganache,white
    milk=mat('Chocolate tempered','482019',.318,.105,grain=.065,scale=100,tone=('622c18',1.4),sss=.045)
    stamp=mat('Embossed cacao','804526',.255,.14,grain=.055)
    dark=mat('Chocolate noir','29100b',.29,.20,grain=.08,tone=('421d14',2))
    cream=mat('Champagne silk','dfae78',.385,.12,grain=.10,scale=255,tone=('ffeace',.62),spec=.36)
    cream.node_tree.nodes.get('Principled BSDF').inputs['Sheen Weight'].default_value=.25
    gold=mat('Brushed gilt','f9b35c',.27,.32,metal=.91,grain=.12,scale=205)
    cocoa=mat('Cacao beans','421307',.55,0,grain=.86,scale=51,tone=('8c4726',7))
    shard=mat('Broken nibs','341007',.49,0,grain=.61,scale=56,tone=('6f351c',7))
    ganache=mat('Caramel','994919',.205,.26,tone=('c97631',5))
    white=mat('Cream','fdd498',.27,.21,sss=.07)

# Each stroke is a cubic pressure curve, starting with x,y and radius.
# The specification is shared with the small vector wordmark.
SCRIPT=[
 [(6,45,1.3),(0,24,3,79,1,2,93,26,6.6),(111,67,7,34,103,3,9,81,1.5),(1,74,1.8,17,68,1,50,81,1)],
 [(66,11,1.3),(42,23,3,46,54,7.9,20,80,4),(15,85,2,8,86,1,4,83,.55)],
 [(130,41,1),(121,26,2,97,43,5.3,95,62,5.8),(91,89,5.3,124,74,2,129,49,1.3),(134,34,1,121,33,3,119,43,2.6),(116,56,1,139,48,1.5,145,36,1)],
 [(145,37,1.4),(160,19,5,134,65,5.8,147,73,4.2),(154,78,3,176,46,1.3,174,30,1.4),(173,27,1.2,163,39,3.8,173,44,2.3),(178,47,1,181,45,.8,188,39,.7)],
 [(185,53,1.8),(198,53,2,220,29,2.7,206,28,4),(196,26,4,174,47,5.6,180,62,5.4),(187,79,4,214,61,1.5,224,42,.85)],
 [(69,93,.4),(122,71,2.8,186,99,1.6,220,66,.45)]
]
def strokes():
    for start,*curves in SCRIPT:
        seq=[start]
        for vals in curves:
            a=seq[-1];b=vals[:3];c=vals[3:6];d=vals[6:9]
            for i in range(1,33):
                t=i/32;w=1-t
                seq.append(tuple(w**3*a[j]+3*w*w*t*b[j]+3*w*t*t*c[j]+t**3*d[j] for j in range(3)))
        yield seq
def emboss(where,width,material,parent):
    sc=width/225
    for seq in strokes():
        items=[((x-114)*sc+where[0],(52-y)*sc+where[1],where[2],r) for x,y,r in seq]
        strand('Dove',items,sc*2.03,material,parent,res=5)
def chocolate(loc,tilt):
    bar=create_object('Lait',loc=loc)
    bar.rotation_euler=tilt
    xp,yp=1.075,.865
    tablet('Milk chocolate',xp*4-.006,yp*3-.006,[(.05,0,.09),(.018,.006,.076),(.003,.022,.073),(0,.044,.07),(0,.143,.07),(.007,.174,.073),(.022,.188,.077),(.058,.190,.08)],milk,(0,0,0),bar)
    for j in (-1,0,1):
        for i in (-1.5,-.5,.5,1.5):
            if j==0 and i==.5:continue
            center=j==0 and i==-.5;w=xp*(2 if center else 1);x=0 if center else i*xp
            top=.21+.19
            prof=[(.002,-.016,.054),(.003,.012,.059),(.01,.042,.063),(.07,.154,.081),(.091,.184,.083),(.11,.197,.085),(.134,.205,.077),(.153,.207,.073),(.167,.20,.065),(.177,.189,.060),(.192,.185,.052),(.215,.186,.042),(.23,.19,.033),(.286,.192,.034)]
            tablet('Dove tablet',w-.012,yp-.012,prof,milk,(x,j*yp,.19),bar)
            if center:
                emboss((0,0,.384),1.28,stamp,bar)
            else:
                for du in (0,.065):
                    items=[]
                    for k in range(61):
                        q=k/60
                        items.append((x-.22+q*.44,j*yp-.084+q*.21+sin(q*5.7)*.059-du,.384,.05+sin(q*pi)**1.2))
                    strand('Ripple',items,.036-du*.18,milk,bar)
    return bar
def berry(loc,rot,sz=1):
    b=create_object('Wild strawberry',loc=loc)
    b.rotation_euler=rot;b.scale=(sz,sz,sz)
    red=mat('Ripe','830203',.328,.25,grain=.17,scale=76,tone=('db1207',6),sss=.24)
    pip=mat('Pips','ffc36d',.39,.15,tone=('a45118',20))
    green=mat('Sepals','234215',.45,.05,grain=.28,tone=('72902d',9))
    def shape(v):
        s=(v-.5)*pi
        return (.426+.077*sin(s*1.7))*cos(s),.54*sin(s)-.077*exp(-((1-v)/.066)**2)
    pts=[]
    for j in range(14):
        v=.087+j*.061;r,z=shape(v);n=max(round(r*2*pi/.104),4)
        for k in range(n):
            t=((k+R.uniform(-.14,.14)+.48*(j%2))/n)*2*pi
            w=v+R.uniform(-.009,.009);r,z=shape(w)
            pts.append((r*cos(t),r*sin(t),z,t,w))
    import numpy as np
    a=np.arange(228)[None,:]*(pi*2/228)
    v=np.linspace(.0003,.9997,156)[:,None];s=(v-.5)*pi
    rad=(.426+.077*np.sin(s*1.7))*np.cos(s)
    z=.54*np.sin(s)-.077*np.exp(-((1-v)/.066)**2)
    x,y=rad*np.cos(a),rad*np.sin(a)
    displace=np.zeros_like(x)
    for u0,v0,z0,t,w in pts:
        d=(x-u0)**2+(y-v0)**2+.72*(z-z0)**2
        displace+=np.exp(-d/.00083)*-.026+np.exp(-d/.00228)*.009
    displace+=.006*np.sin(5*a+3*v)+.003*np.cos(8*a-17*v)
    mod=rad+displace*np.cos(s);xl=mod*np.cos(a);yl=mod*np.sin(a);zl=z+displace*np.sin(s)
    grid('Berry',lambda u,v:(xl[round(v*155),round(u*228)],yl[round(v*155),round(u*228)],zl[round(v*155),round(u*228)]),228,155,red,parent=b,loop=True)
    for x,y,z,t,w in pts:
        s=(w-.5)*pi;p=Vector((x,y,z))-.008*Vector((cos(s)*cos(t),cos(s)*sin(t),sin(s)))
        sphere('Seed',p,(.011,.011,.019),pip,b,(0,-s,t),5)
    for j in range(9):
        t=j*2*pi/9;f=R.uniform(-.17,.08);l=R.uniform(.295,.48)
        def leaf(u,v):
            d=(2*v-1);w=.09*sin(pi*u)**.68*(1+.075*sin(44*u))*d
            r=.023+u*l
            return r*cos(t)-w*sin(t),r*sin(t)+w*cos(t),.481+.066*sin(pi*u)+f*u+.029*d*d*sin(pi*u)
        o=grid('Crown',leaf,27,8,green,parent=b);o.modifiers.new('Leaf','SOLIDIFY').thickness=.002
    strand('Stem',[(.065*k*k/400,0,.47+.16*k/20,1-k*.02) for k in range(21)],.049,green,b)
def nibs(x,y,floor,n=45,s=.65):
    for i in range(n):
        a=R.random()*pi*2;d=s*R.random()**1.7
        x1=x+d*cos(a);y1=y+.59*d*sin(a)
        sc=.01+R.random()**3*.091
        k=R.randint(4,7)
        ang=R.random()*2*pi;skew=R.uniform(.53,1.47)
        def layer(z,off):
            return [(sc*R.uniform(.68,1.28)*cos(j*2*pi/k+ang+off),sc*skew*R.uniform(.75,1.25)*sin(j*2*pi/k+ang+off),sc*z*R.uniform(.74,1.38)) for j in range(k)]
        o=sculpt('Nib',[layer(0,0),layer(.4,.1),layer(1.16,.3)],shard if i%5 else milk,(x1,y1,floor(x1,y1)))
        o.rotation_euler=(R.random()*.5,R.random()*.37,0)
        for f in o.data.polygons:f.use_smooth=False
def bean(x,y,ang,floor,sz=1):
    o=create_object('Bean',loc=(x,y,floor(x,y)+.107*sz));o.rotation_euler.z=ang;o.scale=(sz,sz,sz)
    for j in (1,-1):
        def fn(u,v):
            a=2*pi*u;t=pi*v;w=sin(t)**.86
            nz=noise(Vector((cos(a)*2,sin(a)*2,t*5+j*4)))*.006
            return .252*cos(t),(.077*j+.088*cos(a))*w+.018*sin(5*t)+nz,(.106*sin(a)+nz)*w
        grid('Bean',fn,56,50,cocoa,parent=o,loop=True)
def dawn():
    def linen(x,y):
        z=.018*sin(2*x+2.5*y)+.038*sin(2*x-y+.4)
        for c,w,h in ((-4.2,.92,.52),(-3.5,.29,.23),(-2.82,.35,.16),(2.8,.44,.29),(3.6,.50,.62),(4.52,.65,.34)):
            z+=h*exp(-((x+sin(.55*y)*.55+.48*y-c)/w)**2)
        border=1-exp(-(((x+.31)*.977+(y-.147)*.213)/2.84)**14-(((y-.147)*.977-(x+.31)*.213)/1.904)**12)
        border=border**2*(3-2*border)
        z+=.24*exp(-((y-.4*x-2.38)/.31)**2)+.15*exp(-((y+.67*x+2.52)/.38)**2)
        return z*border+.009
    grid('Satin',lambda u,v:(18*u-9,16*v-8,linen(18*u-9,16*v-8)),355,252,cream)
    chocolate((-.31,.147,.017),(0,.002,.215))
    berry((2.5,.56,linen(2.5,.56)+.411),(-.14,.755,-.15),1.12)
    bean(1.79,-1.23,-.41,linen,1.01);bean(2.28,-1.39,.54,linen,.89)
    bean(-2.91,1.76,-.14,linen,1.1);bean(-2.18,2.136,.91,linen,.85)
    nibs(1.30,-1.54,linen,54,.56);nibs(2.81,-.9,linen,35,.51);nibs(-3.05,1.61,linen,31,.485);nibs(-1.45,-2.12,linen,26,.65)
    area('Cream box',(-4,2.8,5),(0,0,0),3.5,3.6,472,'ffeddb',.1)
    area('Sunrise',(.5,5,2.4),(0,0,.02),5,.68,426,'ffd89c',.16)
    area('Foil',(4,-.45,3),(0,0,.3),.85,4.4,157,'ffe9d4',-.52)
    area('Bounce',(-1,-5,4),(0,0,0),5,3.8,89,'e8efff')
    camera(lambda t:((-.06+3.2*t,-7.55+.55*t,11.98-1.35*t),(-.075+.77*t,.07-.093*t,.28),64+1.5*t),(-.2,-.07,.37),.166)
def main():
    global OPEN_GATE
    ap=argparse.ArgumentParser()
    ap.add_argument('--open-gate',action='store_true',help='B only. Extend the sensor, keeping optics, shutter and the central 640 x 360 framing.')
    ap.add_argument('out',type=Path);ap.add_argument('shot',choices=['A','B'])
    ap.add_argument('--frames',default='17');ap.add_argument('--width',default=640,type=int)
    ap.add_argument('--samples',default=32,type=int);ap.add_argument('--threads',default=6,type=int)
    ap.add_argument('--device',default='CPU',choices=['CPU','OPTIX','CUDA'])
    args=ap.parse_args()
    OPEN_GATE=args.open_gate
    if OPEN_GATE and (args.width!=960 or args.shot!='B'):raise ValueError('Use --width 960 for the open gate B plate')
    if args.width%16:raise ValueError('Use 16:9')
    args.out.mkdir(exist_ok=True,parents=True)
    scene_setup(args);palette()
    if args.shot=='A':dawn()
    else:dusk()
    for frame in (range(36) if args.frames=='all' else map(int,args.frames.split(','))):
        if not 0<=frame<36:raise ValueError('frame')
        scene.frame_set(frame)
        f=args.out/(args.shot+'_%04d.png'%frame)
        if f.exists():raise FileExistsError(f)
        scene.render.filepath=str(f)
        bpy.ops.render.render(write_still=True)
        print('Saved',f,flush=True)

def praline():
    heart=create_object('Heart of cocoa')
    def ring(angle,dist,h):
        u=sin(-angle)
        return (1.659*dist*(.814*u**3+.186*u),dist*(13*cos(angle)-5*cos(2*angle)-2*cos(3*angle)-cos(4*angle)+2.48-1.62*exp(-((1-cos(angle))/.113)**2))*.102,h)
    prof=[(.10,-.37),(.55,-.37),(.83,-.35),(.916,-.325),(.955,-.26),(.986,-.197),(.999,-.106),(1,.03),(.989,.19),(.951,.303),(.92,.35),(.882,.40),(.844,.433),(.79,.458),(.72,.475),(.63,.488),(.52,.496),(.38,.5),(.18,.502),(.01,.502)]
    velvet=mat('Chocolate couverture','581d11',.258,.21,grain=.046,scale=240,tone=('782b15',3.2),sss=.045)
    sculpt('Silk mousse',[[ring(2*pi*i/196,r,h) for i in range(196)] for r,h in prof],velvet,parent=heart)
    # A satin sugar inlay is laid into the mold, not printed onto the camera.
    emboss((-.033,.104,.511),1.75,white,heart)
    strand('Cocoa piping',[ring(2*pi*i/196,.783,.464) for i in range(196)],.033,ganache,heart,True)
    # Parallel piped couverture threads on the upper left quadrant.
    for j in range(3):
        strand('Truffles',[ring(2*pi*i/196,.848+j*.048,.434-j*.047)+(.2+.8*sin((i-1)/61*pi),) for i in range(1,63)],.033,white if j==0 else ganache,heart)
    for f in [-2,*range(0,37,3),38]:
        t=(f-17.5)/35
        heart.location=(.16+.39*t,-.097+.19*t,.78+.065*cos(5*t))
        heart.rotation_euler=(.16+.14*t,.084-.15*t,-.141+.19*t)
        heart.keyframe_insert('location',frame=f);heart.keyframe_insert('rotation_euler',frame=f)
    return heart

def dusk():
    molten=mat('Chocolate fountain','2d0c07',.323,.104,grain=.012,scale=90,tone=('46170b',.44),sss=.03)
    gloss=mat('Ribbon of milk chocolate','652413',.198,.21,grain=.016,tone=('813618',1.7))
    milkwhite=mat('Ivory chocolate','ffce89',.245,.20,sss=.14)
    def pool(x,y):
        a=(.55*x+y)
        def fold(b,w,h):return h*exp(-((a+.72*sin(x*.89+.34*a)-b)/w)**2)
        k=.138+.862*(1-exp(-((x-.175)/2.39)**6-((y-.17)/2.735)**6))
        return -.45+k*(.03*sin(2.9*x-y*1.1)+.061*sin(x+1.29*y)+fold(1.66,.57,.23)+fold(2.68,.37,.15)+fold(-1.61,.5,.25)+fold(-1.94,.2,.085)+.061*cos(4.5*sqrt((x+.49)**2+(.83*y-.3)**2)))
    puddle=grid('Liquid cacao',lambda u,v:(17*u-8.5,18*v-9,pool(17*u-8.5,18*v-9)),395,372,molten)
    for f in (-2,0,18,35,37):
        t=(f-17.5)/35
        puddle.location=(.33*t,.125*t,.025*sin(4*t))
        puddle.keyframe_insert('location',frame=f)
    praline()
    # Spiral of cream around the heart. Draw successive splines with twist and rolled edges.
    for i in (0,1):
        swirl=create_object('Silk current')
        for f in [-2,*range(0,37,3),38]:
            t=(f-17.5)/35
            xp=.48*t if i else -.56*t
            swirl.location=(xp,-xp*.46+.068*sin(4*t),.075*cos(t*5+.6))
            swirl.keyframe_insert('location',frame=f)
        def ribbon(u,v):
            x=(18 if OPEN_GATE else 10)*(u-.5)
            a=x*.94+2.15
            y=(-2.805-.36*cos(a)-.61*x+.12*sin(1.82*x)) if not i else (3.59+.34*sin(1.3*x)-.72*x+.53*exp(-((x-2.1)/.91)**2))
            r=.31+.18*sin(a+.33)+.26*cos(1.77*x)*cos(1.33*x) if not i else .603+.19*cos(a*1.6)
            tilt=.019+.95*cos(a) if not i else .072+.89*sin(a*1.64)
            h=(1.02+.34*cos(a-.55)) if not i else (.51+.342*sin(1.68*x))
            t=(v-.5)*2
            return (x,y+r*t*cos(tilt),h+sin(tilt)*t*r+.18*(1-t*t)*r)
        o=grid('Silk',ribbon,472 if OPEN_GATE else 262,26,gloss if not i else milkwhite,parent=swirl)
        mod=o.modifiers.new('Silk edge','SOLIDIFY');mod.thickness=.056
        soften(o,.026,4)
        for q in range(3):
            vs=[]
            count=576 if OPEN_GATE else 320
            for k in range(count+1):
                u=k/count
                if OPEN_GATE:u0=(u-.5)*1.8+.5
                else:u0=u
                v=(.18+.07*q+.045*cos(u0*9.3)) if not i else (.73+.052*q+.03*cos(16*u0))
                xyz=ribbon(u,v)
                vs.append((xyz[0],xyz[1],xyz[2]+.008,.6+.4*sin(u0*8.4+q*.07)))
            strand('Ganache trim',vs,(.042 if q!=1 else .018),ganache if i else milkwhite,parent=swirl)
    spots=[glow('ffb342',a) for a in (.7,1.6,2.75)]
    for j in range(105):
        x=R.uniform(-5,5);y=R.uniform(-3.4,3.6);sc=.005+R.random()**3*.076
        h=pool(x,y)+R.uniform(.18,1.47)
        if (x/2.22)**2+(y/1.874)**2<1.06:continue
        m=gold if j%4 else ganache
        sphere('Caramel pearl',(x,y,h),(sc,sc,sc*R.uniform(1,1.25)),m,n=10)
    for j in range(30):
        x=R.uniform(-3.26,3.26);y=R.uniform(-4.4,1.6);h=R.uniform(3.5,5.25)
        if abs(x)<1.71 and y> -2.92:continue
        sc=.016+.021*R.random()
        o=sphere('Bokeh',(x,y,h),(sc,sc,sc),spots[j%3],n=6)
        o.visible_glossy=False;o.visible_diffuse=False;o.visible_shadow=False
    area('Window',(-4,3.41,5),(0,0,0),4.45,2.3,393,'ffdfc5',.39)
    area('Edge',(.24,5,2),(0,0,.27),4,.38,234,'ffc578',-.01)
    area('Outline',(4.82,-.89,2.53),(0,0,.54),.76,4.9,297,'ffe2c2',-.33)
    area('Bounce',(-1,-5,4),(0,0,0),4.5,2.6,78,'fff3e5')
    area('Fillet',(-5,-1,2),(-1,0,1.1),.86,2.1,57,'ffe7cb')
    camera(lambda t:((1.32-3.2*t,-7.44+.51*t,12.45+1.7*t),(-.043-.59*t,.018+.09*t,.74),65.85-2*t),(.275,.15,1.17),.123)

if __name__=='__main__':main()
