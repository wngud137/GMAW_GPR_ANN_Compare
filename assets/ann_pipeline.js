/* Team ANN (ANN_Copy/index.html) inference, browser and Node.
 * decode / layer / infer / controlPoints below are the original page's functions, copied unchanged; only the wrapper
 * (lazy decoding, reading the model from window.ANN_MODEL) is new. infer() returns the 1703 K melt boundary extracted from
 * the reconstructed peak-temperature field (65 radial points, right half). controlPoints() is the page's least-squares
 * Bezier approximation of that boundary, used only for visualisation (not an ANN output). */
(function (root) {
  "use strict";
  function create(model, atobFn) {
    const atob = atobFn || root.atob;
    // ---- original code (ANN_Copy/index.html) ----
    function decode(s){const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new Float32Array(a.buffer)}
    const mean=decode(model.mean), modes=decode(model.modes);
    function layer(x,w,b,activate){return b.map((bias,j)=>{let v=bias;for(let i=0;i<x.length;i++)v+=x[i]*w[i][j];return activate?Math.tanh(v):v})}
    function infer(I,v,x){
     let h=[(I-model.xm[0])/model.xs[0],(v-model.xm[1])/model.xs[1]];
     for(let k=0;k<3;k++)h=layer(h,model.p[2*k],model.p[2*k+1],k<2);
     let i=model.x.findIndex(q=>q>=x);i=Math.max(1,i);const a=(x-model.x[i-1])/(model.x[i]-model.x[i-1]),size=336;
     const field=new Float64Array(size);
     for(let j=0;j<size;j++){let idx=(i-1)*size+j,t=(1-a)*mean[idx]+a*mean[idx+size];for(let k=0;k<h.length;k++){const s=k*mean.length+idx;t+=h[k]*((1-a)*modes[s]+a*modes[s+size])}field[j]=t}
     const points=[],radii=[];
     for(let k=0;k<=64;k++){const angle=k*Math.PI/128,c=Math.cos(angle),s=Math.sin(angle);let low=0,high=Math.min(10/Math.max(c,1e-12),7.5/Math.max(s,1e-12));
     if(field[0]>=1703)for(let n=0;n<22;n++){let r=(low+high)/2,y=2*r*c,z=2*r*s,i=Math.min(Math.floor(y),19),j=Math.min(Math.floor(z),14),a=y-i,b=z-j;let t=(1-a)*((1-b)*field[i*16+j]+b*field[i*16+j+1])+a*((1-b)*field[(i+1)*16+j]+b*field[(i+1)*16+j+1]);if(t>=1703)low=r;else high=r}
     radii.push(low);points.push([low*c,low*s])}
     const A=radii.slice(1).reduce((t,r,i)=>t+r*radii[i]*Math.sin(Math.PI/128),0);
     return {W:radii[0]*2,D:radii[64],A,points};
    }
    // Chord-length least squares on the right half, with a horizontal tangent at the centre.
    function controlPoints(points) {
      const path=points.slice().reverse(), D=path[0][1], R=path[path.length-1][0];
      const lengths=[0];
      for(let j=1;j<path.length;j++) lengths.push(lengths[j-1]+Math.hypot(path[j][0]-path[j-1][0],path[j][1]-path[j-1][1]));
      let aa=0,ab=0,bb=0,ay=0,by=0,bz=0;
      for(let j=0;j<path.length;j++){
        const t=lengths[j]/lengths.at(-1),s=1-t,a=3*s*s*t,b=3*s*t*t;
        const y=path[j][0]-t*t*t*R,z=path[j][1]-(s*s*s+a)*D;
        aa+=a*a;ab+=a*b;bb+=b*b;ay+=a*y;by+=b*y;bz+=b*z;
      }
      const det=aa*bb-ab*ab;
      const clamp=(v,max)=>Math.min(max,Math.max(0,v));
      const y2=clamp((aa*by-ab*ay)/det,R);
      return [[0,D],[clamp((ay*bb-ab*by)/det,y2),D],[y2,clamp(bz/bb,D)],[R,0]];
    }
    // ---- end of original code ----
    /* Display helper for the Bezier approximation (cubic Bernstein form, n points). */
    function bezierPoints(C, n) {
      const out = [];
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1), s = 1 - u, b = [s * s * s, 3 * s * s * u, 3 * s * u * u, u * u * u];
        out.push([b[0] * C[0][0] + b[1] * C[1][0] + b[2] * C[2][0] + b[3] * C[3][0], b[0] * C[0][1] + b[1] * C[1][1] + b[2] * C[2][1] + b[3] * C[3][1]]);
      }
      return out;
    }
    return { infer, controlPoints, bezierPoints };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ANNPipeline = api;
})(typeof window !== "undefined" ? window : globalThis);
