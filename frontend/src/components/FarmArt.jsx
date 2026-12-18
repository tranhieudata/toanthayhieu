// The same illustrations are used on the field, seed packets and market stalls.
export function Produce({ kind, sprout = false }) {
  return <svg viewBox="0 0 64 64" aria-hidden="true" className="farm-produce">
    <ellipse cx="32" cy="57" rx="20" ry="4" fill="#5d3017" opacity=".15"/>
    {sprout ? <g>
      <path d="M32 56 Q34 38 28 25" fill="none" stroke="#327133" strokeWidth="5"/>
      <path d="M31 37 Q3 36 6 12 Q32 10 31 37" fill="#629f30"/>
      <path d="M32 45 Q32 19 59 20 Q62 44 32 45" fill="#9ace3c"/>
      <path d="M16 21l14 15m4 6 15-13" stroke="#376e2d" strokeWidth="2"/>
    </g> : [
      <g transform="rotate(24 32 32)">
        <path d="M32 27Q2 2 24 9L31 18Q25 -8 38 4L36 18Q56 -1 47 16Z" fill="#489636"/>
        <path d="M16 28Q16 15 45 22Q52 28 32 60Q26 63 16 28" fill="#fa8024" stroke="#b64b21" strokeWidth="2"/>
        <path d="M21 28Q26 24 32 25" stroke="#ffcf6a" strokeWidth="4" strokeLinecap="round"/>
        <path d="M19 34h10m8 5h6m-18 7h7" stroke="#c45320" strokeWidth="2.5"/>
      </g>,
      <g transform="rotate(22 32 32)">
        <rect x="18" y="4" width="28" height="50" rx="14" fill="#ffcd36" stroke="#c88116" strokeWidth="2"/>
        {[15,23,31,39].map(y => <path key={y} d={`M20 ${y}h24`} stroke="#e99d16" strokeWidth="2"/>)}
        <path d="M27 7v38m10-38v38" stroke="#ec9b19" strokeWidth="2"/>
        <path d="M32 59Q9 56 8 24Q30 34 32 59" fill="#388644"/>
        <path d="M30 59Q28 39 56 22Q54 59 30 59" fill="#79b634"/>
      </g>,
      <g>
        <path d="M32 15C5 8 3 34 28 56Q32 61 37 56C62 34 59 9 32 15" fill="#ec414a" stroke="#ac2d3c" strokeWidth="2"/>
        <path d="M32 14Q10 0 14 12L23 16L10 24L28 20L32 30L38 20L54 24L42 15Q55 0 33 11L37 2H31Z" fill="#40883c"/>
        {[[18,29],[26,34],[41,31],[35,39],[27,44],[35,50],[47,26]].map(([x,y]) => <ellipse key={x} cx={x} cy={y} rx="1.5" ry="2.2" fill="#ffdf8e"/>)}
      </g>,
      <g>
        <path d="M33 23Q24 10 39 5" fill="none" stroke="#48733b" strokeWidth="7"/>
        {[17,47,25,39,32].map((x,i) => <ellipse key={x} cx={x} cy="37" rx={i===4?10:13} ry={17+i} fill={i%2?'#f18722':'#ffab2e'} stroke="#cc5d1c" strokeWidth="2"/>)}
        <path d="M30 17Q16 -2 5 16Q17 26 30 17" fill="#6ca13a"/>
      </g>,
      <path d="M32 5C15 5 0 57 32 57S49 5 32 5" fill="#fff3cf" stroke="#d6a96b" strokeWidth="3"/>
    ][kind]}
  </svg>;
}

export function FarmSky({ coop }) {
  return <svg className="farm-sky" viewBox="0 0 600 175" aria-hidden="true">
    <defs>
      <linearGradient id="farm-air" x2="0" y2="1"><stop stopColor="#7cd8f5"/><stop offset="1" stopColor="#fff6be"/></linearGradient>
      <g id="farm-tree"><rect x="-6" width="12" height="49" rx="5" fill="#834729"/>
        <circle cy="-7" r="32" fill="#418a4c"/><circle cy="-19" cx="-4" r="29" fill="#73b746"/><circle cy="-30" cx="-10" r="15" fill="#a3d753"/>
        <path d="M0 30V5m0 14L-14 7M0 12l10-12" stroke="#834729" strokeWidth="5" fill="none" strokeLinecap="round"/>
        {[-20,1,17].map((x,i)=><circle key={x} cx={x} cy={i===1?-28:-10} r="5" fill="#ff6051"/>)}
      </g>
    </defs>
    <path fill="url(#farm-air)" d="M0 0H600V175H0Z"/>
    <circle cx="466" cy="45" r="38" fill="#fff7ae" opacity=".5"/><circle cx="466" cy="45" r="28" fill="#ffdd65"/>
    {[20,305,518].map((x,i)=><path key={x} transform={`translate(${x} ${i===1?25:47})`} fill="#fff" opacity=".9" d="M0 0Q0-16 17-12Q32-40 51-14Q72-20 76 0Z"/>)}
    <path fill="#83bf83" d="M0 96Q90 40 240 98Q320 38 413 76Q538 39 600 73V175H0Z"/>
    <path fill="#a0ce5d" d="M0 102Q128 50 273 112Q460 66 600 100V175H0Z"/>
    <path fill="#c0df73" d="M0 126Q250 93 600 114V175H0Z"/>
    <path fill="#f3cf83" d="M203 110Q329 117 339 175H231Q290 135 192 124Z"/>
    <g stroke="#b67a46" strokeWidth="3" fill="#ffebba">
      <path d="M0 126h231v11H0zm342 0h258v11H342z"/>
      {Array.from({length:16},(_,i)=>i*40).filter(x=>x<235||x>340).map(x=><path key={x} d={`M${x} 150v-36l6-6 6 6v36Z`}/>)}
    </g>
    <use href="#farm-tree" transform="translate(75 92) scale(.8)"/>
    <use href="#farm-tree" transform="translate(20 100) scale(1.25)"/>
    <use href="#farm-tree" transform="translate(570 89) scale(1.2)"/>
    <g strokeLinejoin="round">
      <path d="M110 124V68L161 24H219L265 67V124Z" fill="#ac4436"/>
      <path d="M161 24H225L273 70H210Z" fill="#754550" stroke="#593442" strokeWidth="5"/>
      <path d="M109 124V69L161 24L213 69V124Z" fill="#e86343" stroke="#9e4337" strokeWidth="3"/>
      <path d="M98 77L161 20L224 77M110 78H212M110 121H261" stroke="#fff3ca" strokeWidth="8" fill="none"/>
      <path d="M136 125V81H186V125M136 81L186 124M136 124L186 81" fill="#994032" stroke="#fff3ca" strokeWidth="5"/>
      <circle cx="161" cy="56" r="11" fill="#633b37" stroke="#fff3ca" strokeWidth="5"/>
      <path d="M225 85h25v18h-25z" fill="#5c4841" stroke="#fff3ca" strokeWidth="5"/>
    </g>
    <g transform="translate(395 65)">
      <path d="M-17 48L-8 0H8L18 48Z" fill="#fff0bf" stroke="#a86c3c" strokeWidth="3"/>
      <g className="farm-sails">{[0,90,180,270].map(a=><path key={a} transform={`rotate(${a})`} d="M0 0V-43H13L6-14H0" stroke="#aa6744" strokeWidth="3" fill="#fff5d8"/>)}</g>
      <circle r="6" fill="#b85132"/>
    </g>
    {coop && <g transform="translate(487 132)">
      <path d="M-7 10v11m16-11v11" stroke="#e2892b" strokeWidth="5"/>
      <path d="M-29-16L-13-8Q4-9 7-22Q25-30 26-9Q22 16 0 16T-29-16" fill="#fffdf4" stroke="#ba8145" strokeWidth="2"/>
      <path d="M7-22q-3-14 7-7q9-11 10 6Z" fill="#e94b33"/><circle cx="18" cy="-14" r="3"/><path d="M25-14l12 5-12 4" fill="#eb8e21"/>
    </g>}
    {[45,85,235,365,548,580].map(x=><g key={x} transform={`translate(${x} ${155+x%10})`}><circle r="6" fill="#fff"/><circle r="3" fill="#f7ac26"/></g>)}
  </svg>;
}
