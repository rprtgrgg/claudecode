import json,struct,sys
import numpy as np
def load(f):
    b=open(f,'rb').read(); l=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+l])
    o=20+l; bl=struct.unpack('<I',b[o:o+4])[0]; bin_=b[o+8:o+8+bl]
    def acc(i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
        dt={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}[a['componentType']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0)
        arr=np.frombuffer(bin_,dtype=dt,count=a['count']*n,offset=off)
        return arr.reshape(-1,n) if n>1 else arr
    return j,acc
def comps(pos,idx):
    # union by rounded position
    key={}
    vid=np.zeros(len(pos),int)
    for i,p in enumerate(np.round(pos,4)):
        vid[i]=key.setdefault(tuple(p),len(key))
    par=list(range(len(key)))
    def f(x):
        while par[x]!=x: par[x]=par[par[x]]; x=par[x]
        return x
    t=idx.reshape(-1,3)
    for a,b,c in t:
        ra,rb,rc=f(vid[a]),f(vid[b]),f(vid[c]); par[rb]=ra; par[f(rc)]=ra
    lab=np.array([f(vid[t[k][0]]) for k in range(len(t))])
    return t,lab
if __name__=='__main__':
    j,acc=load(sys.argv[1])
    node=j['nodes'][1]; print('node TRS', {k:node.get(k) for k in ('translation','rotation','scale')})
    for pi,p in enumerate(j['meshes'][0]['primitives']):
        pos=acc(p['attributes']['POSITION']); idx=acc(p['indices'])
        mat=j['materials'][p['material']]['name']
        t,lab=comps(pos,idx)
        print(f'prim {pi} {mat} verts {len(pos)} tris {len(t)} bbox {pos.min(0).round(3)} {pos.max(0).round(3)} comps {len(set(lab))}')
        for L in sorted(set(lab), key=lambda L:-(lab==L).sum())[:40]:
            vs=pos[t[lab==L].ravel()]
            print('   comp tris',(lab==L).sum(),'min',vs.min(0).round(3),'max',vs.max(0).round(3))
