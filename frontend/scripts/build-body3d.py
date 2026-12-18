"""
Builds public/fit3d/body.bin and body.json: the 3D figure for the try-on.

Source: the MakeHuman base mesh, skeleton weights and shape targets (released CC0, so free to ship), from
https://github.com/makehumancommunity/makehuman (makehuman/data). Put base.obj, default.mhskel, default_weights.mhw and the
targets listed in TARGETS into one folder and run:  python build-body3d.py <that folder> <frontend/public/fit3d>

Output: a men's and a women's figure standing with arms slightly out, landmarks for fitting a face and the scan's
proportions (eyes, chin, shoulder and hip joints), plus shape changes (weight, muscle, bust, waist,
hips, belly) the site mixes to match a shopper's measurements, a quadratic model of how those changes move height and
girths, and which parts of the body each garment covers.
"""
import json, sys, numpy as np
from scipy.spatial import ConvexHull
src, out = sys.argv[1], sys.argv[2]
V=[];F=[];g=''
for l in open(f'{src}/base.obj'):
    if l.startswith('v '):V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '):g=l.split()[1]
    elif l.startswith('f ') and g=='body':F.append([int(x.split('/')[0])-1 for x in l.split()[1:]])
V=np.array(V)*10  # decimetres to cm
T=np.array([t for f in F for t in([f[0],f[1],f[2]],[f[0],f[2],f[3]] if len(f)==4 else [f[0],f[1],f[2]])])
T=T[[len(set(t))==3 for t in T]];_,i=np.unique(np.sort(T,1),axis=0,return_index=True);T=T[np.sort(i)]
used=np.unique(T);remap=-np.ones(len(V),int);remap[used]=np.arange(len(used))
sk=json.load(open(f'{src}/default.mhskel'));wt=json.load(open(f'{src}/default_weights.mhw'))['weights'];B=sk['bones'];J=sk['joints']
def chain(root):
    s={root};n=0
    while n!=len(s):n=len(s);s|={b for b in B if B[b]['parent'] in s}
    return s
def wsum(roots):
    w=np.zeros(len(V))
    for r in roots:
        for b in chain(r):
            for i,x in wt.get(b,[]):w[i]+=x
    return np.clip(w,0,1)
AW={s:wsum(['upperarm01.'+s]) for s in'LR'};FW={s:wsum(['lowerarm01.'+s]) for s in'LR'}
UA={s:np.zeros(len(V)) for s in 'LR'}
for s in 'LR':
    for i,x in wt.get('upperarm01.'+s,[]):UA[s][i]+=x
NECK=wsum(['neck01']);armv=AW['L']+AW['R']
def tgt(n):
    d=np.zeros_like(V)
    for l in open(f'{src}/{n}.target'):
        p=l.split()
        if len(p)==4 and p[0][0]!='#':d[int(p[0])]=[float(x)*10 for x in p[1:]]
    return d
jt=lambda v,n:v[J[n]].mean(0)
def rot(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);x=np.cross(a,b);c=a@b;K=np.array([[0,-x[2],x[1]],[x[2],0,-x[0]],[-x[1],x[0],0]]);return np.eye(3)+K+K@K/(1+c)
def pose(v,deg=13):
    o=v.copy()
    for s in'LR':
        h=jt(v,f'upperarm01.{s}____head');e=jt(v,f'lowerarm01.{s}____head');w=jt(v,f'wrist.{s}____head');sg=np.sign(h[0]);t=np.radians(deg)
        d=np.array([sg*np.sin(t),-np.cos(t),0.04]);R=rot(e-h,d);q=(v-h)@R.T+h;R2=rot((w-e)@R.T,d+[0,0,.12]);e2=(e-h)@R.T+h;q2=(q-e2)@R2.T+e2
        a=AW[s][:,None];f=FW[s][:,None];q=q*(1-f)+q2*f;o=o*(1-a)+q*a
    return o
TB=T[armv[T].max(1)<.5]
def ring(v,y):
    a=v[TB];p=[]
    for i,j in((0,1),(1,2),(2,0)):
        A,C=a[:,i],a[:,j];k=(A[:,1]-y)*(C[:,1]-y)<0;t=(y-A[k,1])/(C[k,1]-A[k,1]);p.append(A[k][:,[0,2]]+t[:,None]*(C[k]-A[k])[:,[0,2]])
    p=np.concatenate(p);return ConvexHull(p).area
def measure(v):
    lo=v[used,1].min();H=v[used,1].max()-lo;v=v-[0,lo,0]
    return [H,max(ring(v,H*q) for q in np.arange(.70,.756,.005)),ring(v,H*.602),max(ring(v,H*q) for q in np.arange(.49,.546,.005))]
SHARED=[('bust','measure-bust-circ-incr'),('waist','measure-waist-circ-incr'),('hips','measure-hips-circ-incr'),('belly','stomach-pregnant-incr')]
man={};blob=[];arrays={}
def put(name,a,kind):
    a=a[used]
    if kind=='i16':q=np.round(a*50).astype(np.int16);scale=1/50
    else:
        m=np.abs(a).max() or 1;scale=m/127;q=np.round(a/scale).astype(np.int8)
    off=sum(len(b) for b in blob);blob.append(q.tobytes());arrays[name]=dict(offset=off,type=kind,scale=scale,count=int(q.size))
    while sum(len(b) for b in blob)%4:blob.append(b'\0')
rng=np.random.default_rng(0);fits={};anchors={}
HEADW=wsum(['head']);LEGW={s:wsum(['upperleg01.'+s]) for s in 'LR'}
def anchor(v,p,k=10,mask=None):
    # a point inside or on the body, as the mean of nearby surface vertices plus an offset, so it follows any shape change
    cand=used if mask is None else used[mask[used]]
    d=np.sum((v[cand]-p)**2,1);idx=cand[np.argsort(d)[:k]]
    return dict(v=[int(remap[i]) for i in idx],o=(p-v[idx].mean(0)).round(3).tolist())
for sex in('male','female'):
    base=V+tgt(f'caucasian-{sex}-young');P=pose(base)
    d={'weightUp':tgt(f'universal-{sex}-young-averagemuscle-maxweight'),'weightDown':tgt(f'universal-{sex}-young-averagemuscle-minweight'),'muscle':tgt(f'universal-{sex}-young-maxmuscle-averageweight')}
    d.update({k:tgt(n) for k,n in SHARED})
    put(sex+'.base',P,'i16')
    # landmarks for fitting a face to the head, and the joints the scan's proportions refer to
    hm=HEADW>.5;hv=used[hm[used]];front=hv[np.argmax(P[hv,2])];eyes=[jt(P,f'eye.{s}____head') for s in 'LR']
    mid=(eyes[0]+eyes[1])/2;mline=hv[np.abs(P[hv,0]-mid[0])<0.4]
    chin=mline[np.argmin(np.where(P[mline,2]>mid[2]-2.5,P[mline,1],1e9))]
    top=hv[np.argmax(P[hv,1])]
    anchors[sex]=dict(eyeL=anchor(P,eyes[0],mask=hm),eyeR=anchor(P,eyes[1],mask=hm),nose=anchor(P,P[front],1),chin=anchor(P,P[chin],1),top=anchor(P,P[top],1),
      shoulderL=anchor(P,jt(P,'upperarm01.L____head')),shoulderR=anchor(P,jt(P,'upperarm01.R____head')),
      hipL=anchor(P,jt(P,'upperleg01.L____head')),hipR=anchor(P,jt(P,'upperleg01.R____head')))
    D={k:pose(base+x)-P for k,x in d.items()}
    for k,x in D.items():put(f'{sex}.{k}',x,'i8')
    # how the shape controls move height and girths: quadratic fit on random mixes
    names=['weight','muscle','bust','waist','hips','belly'];X=[];Y=[]
    for _ in range(220):
        c=np.r_[rng.uniform(-1,1),rng.uniform(0,1),rng.uniform(-1,1,3),rng.uniform(0,1)]
        v=P+(c[0]*D['weightUp'] if c[0]>0 else -c[0]*D['weightDown'])+c[1]*D['muscle']+sum(c[2+i]*D[k] for i,k in enumerate(['bust','waist','hips']))+c[5]*D['belly']
        X.append(c);Y.append(measure(v))
    X=np.array(X);Y=np.array(Y)
    def feats(X):
        cols=[np.ones(len(X))]+[X[:,i] for i in range(6)]+[X[:,i]*X[:,j] for i in range(6) for j in range(i,6)];return np.c_[tuple(cols)]
    C=np.linalg.lstsq(feats(X),Y,rcond=None)[0];res=feats(X)@C-Y
    print(sex,'model fit error (cm) H/chest/waist/hip:',np.abs(res).max(0).round(2),'ranges',Y.min(0).round(0),Y.max(0).round(0))
    fits[sex]=dict(controls=names,coef=C.T.round(5).tolist())
# garments: which vertices each covers (same topology for both figures), worked out on the men's figure
P=pose(V+tgt('caucasian-male-young'));y=P[:,1]-P[used,1].min();H=y[used].max();yy=y/H
def along(s):  # 0 at the shoulder, 1 at the elbow
    h=jt(P,f'upperarm01.{s}____head');e=jt(P,f'lowerarm01.{s}____head');return ((P-h)@(e-h))/np.sum((e-h)**2)
sleeve={s:(AW[s]>.5)&(along(s)<.7)&(along(s)>-.6) for s in 'LR'}  # to just above the elbow, as the tee's own sleeve
torso=(armv<.5)&(yy>.482)&(yy<.86)&(NECK<.35)
tee=torso|sleeve['L']|sleeve['R']
jeans=(armv<.5)&(yy>.045)&(yy<.585)
def faces(mask):
    t=T[mask[T].all(1)];return remap[t]
grp=np.zeros(len(V),np.uint8)  # 1 torso, 2/3 sleeves, 4 seat (above the crotch), 5/6 legs
crotch=.47
grp[torso]=1;grp[sleeve['L']]=2;grp[sleeve['R']]=3
grp[jeans&(yy>=crotch)]=np.where(torso[jeans&(yy>=crotch)],1,4);grp[jeans&(yy<crotch)&(P[:,0]>0)]=5;grp[jeans&(yy<crotch)&(P[:,0]<=0)]=6
# seat vertices that are also tee torso: jeans need their own label
jg=np.zeros(len(V),np.uint8);jg[jeans&(yy>=crotch)]=4;jg[jeans&(yy<crotch)&(P[:,0]>0)]=5;jg[jeans&(yy<crotch)&(P[:,0]<=0)]=6
tg=np.zeros(len(V),np.uint8);tg[torso]=1;tg[sleeve['L']]=2;tg[sleeve['R']]=3
def raw(name,a,dtype):
    q=np.ascontiguousarray(a,dtype=dtype);off=sum(len(b) for b in blob);blob.append(q.tobytes());arrays[name]=dict(offset=off,type=np.dtype(dtype).name,count=int(q.size))
    while sum(len(b) for b in blob)%4:blob.append(b'\0')
raw('faces',remap[T].reshape(-1),np.uint16)
raw('arm',np.round(np.clip(armv,0,1)[used]*255),np.uint8);raw('head',np.round(np.clip(HEADW,0,1)[used]*255),np.uint8)
raw('tee.faces',faces(tee).reshape(-1),np.uint16);raw('tee.group',tg[used],np.uint8)
raw('jeans.faces',faces(jeans).reshape(-1),np.uint16);raw('jeans.group',jg[used],np.uint8)
# logo spots, as vertex numbers: left chest of the tee, right front of the jeans by the waistband
def near(pt):return int(remap[used[np.argmin(np.sum((P[used]-pt)**2,1))]])
front=P[used][:,2].max()
chest=near([-0.09*H,P[used,1].min()+.72*H,front]);pocket=near([0.075*H,P[used,1].min()+.54*H,front])
json.dump(dict(vertices=int(len(used)),arrays=arrays,fits=fits,anchors=anchors,spots=dict(teeLogo=chest,jeansLogo=pocket),
  heights=dict(chest=[.70,.755],waist=.602,hip=[.49,.545],crotch=crotch,knee=.285,ankle=.045)),open(f'{out}/body.json','w'))
open(f'{out}/body.bin','wb').write(b''.join(blob))
print('wrote',sum(len(b) for b in blob)//1024,'KB')
