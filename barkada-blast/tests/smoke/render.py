import sys, numpy as np
from PIL import Image, ImageDraw
from glbinfo import load, comps
def render(f, out, view='side', hilite=None):
    j,acc=load(f)
    tris=[]
    for pi,p in enumerate(j['meshes'][0]['primitives']):
        pos=acc(p['attributes']['POSITION']).astype(float)
        idx=acc(p['indices'])
        m=j['materials'][p['material']]['pbrMetallicRoughness']['baseColorFactor']
        col=np.array(m[:3])**(1/2.2)
        t,lab=comps(pos,idx)
        big=max(set(lab),key=lambda L:(lab==L).sum())
        for k,tr in enumerate(t):
            c=col
            if hilite is not None and pi==hilite and lab[k]==big: c=np.array([0.9,0.2,0.2])
            tris.append((pos[tr],c))
    W,H=1000,500
    allp=np.concatenate([t for t,_ in tris])
    if view=='side': P=lambda v: v[:,[0,2]]; D=lambda v: -v[:,1].mean()
    else: # 3/4 from behind-right, above
        a=np.radians(35); b=np.radians(20)
        R=np.array([[np.cos(a),np.sin(a),0],[-np.sin(a),np.cos(a),0],[0,0,1]])
        R2=np.array([[1,0,0],[0,np.cos(b),-np.sin(b)],[0,np.sin(b),np.cos(b)]])
        M=R2@R
        P=lambda v:(v@M.T)[:,[0,2]]; D=lambda v:-(v@M.T)[:,1].mean()
    pa=P(allp); mn,mx=pa.min(0),pa.max(0); s=min((W-40)/(mx-mn)[0],(H-40)/(mx-mn)[1])
    img=Image.new('RGB',(W,H),(200,210,220)); d=ImageDraw.Draw(img)
    L=np.array([0.3,-0.5,0.8]); L/=np.linalg.norm(L)
    for v,c in sorted(tris,key=lambda tc:D(tc[0]),reverse=True):
        n=np.cross(v[1]-v[0],v[2]-v[0]); nn=np.linalg.norm(n)
        sh=0.45+0.55*abs(np.dot(n/nn,L)) if nn>0 else 0.6
        q=(P(v)-mn)*s+20; q[:,1]=H-q[:,1]
        d.polygon([tuple(x) for x in q],fill=tuple(int(255*min(1,x*sh*2.2)) for x in c))
    img.save(out)
render(sys.argv[1],sys.argv[2],sys.argv[3] if len(sys.argv)>3 else 'side', int(sys.argv[4]) if len(sys.argv)>4 else None)
