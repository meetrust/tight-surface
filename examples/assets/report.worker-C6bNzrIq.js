(function(){let e=e=>e.reduce((e,t)=>e+t,0);function t(e,t){let n=e.trim().split(/\s+/);if(n.length<2||n.length>16||n.some(e=>!/^[1-9]\d{0,4}$/.test(e)||Number(e)>6e4))throw RangeError(`${t}请输入 2–16 个整数（1–60000），用空格分隔。`);return n.map(Number)}function*n({a:n,b:r}){let i=t(n,`基准组`),a=t(r,`对照组`);if(i.length!==a.length)throw RangeError(`两组数量不同，请补齐或删去多余的记录。`);let o=i.length,s=[...i,...a],c=e(i),l=e(a),u=Math.abs(c-l),d=1;for(let e=1;e<=o;e++)d=d*(o+e)/e;yield{checked:0,total:d};let f=i.map((e,t)=>t),p=c,m=0;for(let e=1;Math.abs(2*p-c-l)>=u&&m++,e!==d;e++){e%1e6==0&&(yield{checked:e,total:d});let t=o-1;for(;f[t]===o+t;)t--;let n=f[t]+1;for(;t<o;t++)p+=s[n]-s[f[t]],f[t]=n++}let h=100*m/d,g=h<.01?`不足 0.01`:h.toFixed(2);return`# 请求耗时对比

- 基准组均值 ${(c/o).toFixed(2)} 毫秒
- 对照组均值 ${(l/o).toFixed(2)} 毫秒
- 均值相差 ${(u/o).toFixed(2)} 毫秒

## 等量重分组

均值差不小于原差值的分组占 ${m} / ${d}（${g}%）。

## 输入记录（每组 ${o} 条，单位为毫秒）

- 基准组为 ${i.join(`、`)}
- 对照组为 ${a.join(`、`)}`}let r=new MessageChannel,i,a;function o(e){i=void 0,self.postMessage(e),self.close()}function s(){if(i)try{let{done:e,value:t}=i.next();if(e)return o({state:`Success`,markdown:t});let n=Math.floor(t.checked*100/t.total);a!==n&&(a=n,self.postMessage({state:`Pending`,progress:a})),r.port2.postMessage(null)}catch(e){if(!(e instanceof RangeError))throw e;o({state:`Error`,error:e.message})}}r.port1.onmessage=s,self.onmessage=({data:e})=>{e===`cancel`?(i.return(),o({state:`Cancelled`})):(i=n(e),s())}})();