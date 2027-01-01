import { base } from '../nav';
import { useLayoutEffect, useRef, useState } from 'react';

const choices = [2, 4, 5, 6];

export default function Measure() {
  const sample = useRef<HTMLDivElement>(null);
  const [step, select] = useState(5);
  const [gap, measure] = useState<number>();
  useLayoutEffect(() => {
    const [upper, lower] = sample.current!.children;
    const read = () => {
      if (upper.getClientRects().length) measure(Math.round(lower.getBoundingClientRect().top - upper.getBoundingClientRect().bottom));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(sample.current!);
    return () => observer.disconnect();
  }, [step]);
  const short = gap !== undefined && gap < 24;

  return <>
    <div className="stage drawing" data-ts-role="marks">
      <div className="file"><b>weekly.html</b><span>周报示意</span></div>
      <div className="specimen" ref={sample} style={{ gap: 'var(--sp-' + step + ')' }}>
        <div><b>本周进展</b><span>section 01</span></div>
        <div><b>下周安排</b><span>section 02</span></div>
        <div className="measure-line" data-short={short} aria-hidden="true" style={{ height: 'var(--sp-' + step + ')' }}>
          <span key={gap}>{gap ?? 24} px</span>
        </div>
      </div>
    </div>
    <div className="step-choice" role="group" aria-label="切换间距">
      {choices.map(n => <button key={n} type="button" className="act"
        aria-pressed={step === n} onClick={() => select(n)}>sp-{n}</button>)}
    </div>
    <p role="status" aria-atomic="true">
      <b className={short ? 'bad' : 'good'}>{gap === undefined ? '静态示意值' : '浏览器实距'} {gap ?? 24} px</b>
      {short ? '面板间距不足 24 px。选 sp-5 修复。' :
        '已达一级表面下限。选 sp-2 试试反例。'}
    </p>
    <noscript>启用脚本后可切换间距并测量。</noscript>
    <a className="deeper diagnosis" href={base + '/contracts/#Surface'}>对照 surface-gap 离线诊断
      <svg className="i" aria-hidden="true"><use href="#i-chevron-right" /></svg>
    </a>
  </>;
}
