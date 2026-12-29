export default function StudyGeometry() {
  return <svg className="hub-cube" viewBox="0 0 220 230" aria-hidden="true">
    <defs>
      <linearGradient id="glass-face" x2="1" y2="1">
        <stop stopColor="#e7fcff" stopOpacity=".6"/><stop offset=".48" stopColor="#6bbfff" stopOpacity=".16"/><stop offset="1" stopColor="#ddffff" stopOpacity=".42"/>
      </linearGradient>
      <filter id="edge-light" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="3"/></filter>
    </defs>
    <g fill="url(#glass-face)" stroke="#d6f5ff" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M18 60 110 16 202 60 110 104Z"/>
      <path d="M18 60 110 104V214L18 170Z"/>
      <path d="M110 104 202 60V170L110 214Z"/>
      <path d="M18 170 110 126 202 170M110 126V16" opacity=".35" fill="none"/>
    </g>
    <path d="M110 104 202 60M110 214 202 170" stroke="#ffae00" strokeWidth="9" filter="url(#edge-light)"/>
    <path d="M110 104 202 60M110 214 202 170" stroke="#fff29c" strokeWidth="4" strokeLinecap="round"/>
  </svg>;
}
