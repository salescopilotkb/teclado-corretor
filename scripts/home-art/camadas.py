import subprocess, numpy as np
def rd(f,w=None):
    W,H=map(int,subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=width,height','-of','csv=p=0:s=x',f]).decode().strip().split('x'))
    return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',f,'-f','rawvideo','-pix_fmt','rgba','-']),np.uint8).reshape(H,W,4).astype(np.float32).copy()
def wr(f,a,crop,out_w):
    x0,y0,x1,y1=crop; a=a[y0:y1,x0:x1].copy()
    a[...,3][a[...,3]<10]=0; a[...,:3][a[...,3]==0]=0
    h,w=a.shape[:2]; oh=round(h*out_w/w)
    # reduz com alfa pré-multiplicado: sem franja clara na borda
    subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',f'{w}x{h}','-i','-','-vf',f'premultiply=inplace=1,scale={out_w}:{oh}:flags=lanczos,unpremultiply=inplace=1','-frames:v','1',f],input=np.clip(a,0,255).astype(np.uint8).tobytes(),check=True)
    print(f,out_w,oh)
S=2 # trabalha em 2048
for p in ('pasta','equipe','cubos'): subprocess.run(['ffmpeg','-v','error','-y','-i',f'{p}-A.png','-vf','scale=2048:-1:flags=lanczos',f'{p}-2k.png'],check=True)
yy,xx=np.mgrid[0:2048,0:2048].astype(np.float32)/S
soft=lambda d,w=1.2: np.clip(0.5-d/w,0,1) # d<0 dentro
# PASTA: inteira
wr('l-pasta.png',rd('pasta-2k.png'),(100,166,1780,1616),900)
# CUBOS: três camadas, corte na lateral do cubo grande
c=rd('cubos-2k.png')
main=np.clip((xx-252)/1.5,0,1)*np.clip((776.5-xx)/1.5,0,1)
# canto arredondado de cima/baixo do cubo grande: acima da lateral, os pequenos não chegam
L=c.copy(); L[...,3]*=(xx<255); R=c.copy(); R[...,3]*=(xx>773)
M=c.copy(); M[...,3]*=main
crop=(80,500,1970,1580)
for n,a in (('l-cubo-esq',L),('l-cubo-dir',R),('l-cubo-k',M)): wr(n+'.png',a,crop,900)
# EQUIPE: pessoas (sobem) e base (fica)
e=rd('equipe-2k.png')
def dome(cx,rx,top,base,r=26,k=2.3):
    # meia superelipse com base reta levemente curva
    t=np.clip((base-yy)/(base-top),0,1)
    half=rx*np.power(np.clip(1-np.power(t,k),0,1),1/k)
    d=np.abs(xx-cx)-half
    b=yy-(base-6*np.square((xx-cx)/rx)*1.0)
    # cantos de baixo arredondados
    cxr=rx-r; ddx=np.abs(xx-cx)-cxr; ddy=yy-(base-r)
    corner=np.where((ddx>0)&(ddy>0),np.hypot(ddx,ddy)-r,-1e3)
    return np.maximum(np.maximum(d,b),corner)
ball=lambda cx,cy,r: np.hypot(xx-cx,yy-cy)-r
d=np.minimum.reduce([ball(525,319,127.5),dome(526,207,444,700),ball(250.5,418,91),dome(216,110,506,678),ball(784.5,412,91.5),dome(816,111,502,678)])
disc=np.hypot((xx-513)/482,(yy-705)/63)-1 # topo do disco (elipse), <0 dentro
above=yy<651
P=e.copy(); P[...,3]*=np.where(above,1,soft(d-0.5,2.0))
B=e.copy(); hole=(d<3)&(disc<0)
np.save('d.npy',d)
# preenche o topo do disco embaixo das pessoas: cor da linha logo abaixo dos corpos, suavizada
B[...,3]=np.where(yy<640,0,B[...,3])
out=(disc>=0.0)&(yy<700); 
edge=np.clip(-disc*60,0,1)
B[...,3]=np.where(yy<706,255*edge*(xx>31)*(xx<996),B[...,3])
rows=lambda x: 0
ref=e[int(716*S)] # linha limpa do disco logo abaixo do corpo do meio
k=np.ones(61)/61
smooth=np.stack([np.convolve(np.pad(ref[:,i],30,mode='edge'),k,'valid') for i in range(3)],-1)
dark=np.array([40,34,37],np.float32)
t=np.clip((yy-642)/(716-642),0,1)[...,None]
fill=dark*(1-t)+smooth[None,:,:]*t
m=(np.clip((4-d)/3,0,1)*(yy<716))[...,None]
m=np.maximum(m,((yy<706)&(e[...,3]<250))[...,None].astype(np.float32))
B[...,:3]=B[...,:3]*(1-m)+fill*m
crop=(50,370,2004,1676)
wr('l-equipe.png',P,crop,900); wr('l-base.png',B,crop,900)
