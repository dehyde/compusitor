// Approximate lay-flat shape for comparing fabric and paper. The standard
// front region is 12 × 16 inches. Fit the drawing without stretching it.
export function shirt(svg, fabric, back = false, large = false) {
  const art = svg.replace(
    /width="\d+" height="\d+"/,
    (large
      ? 'x="165" y="128" width="270" height="324"'
      : 'x="192" y="141" width="216" height="288"') + ' preserveAspectRatio="xMidYMin meet"',
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" role="img" aria-label="Illustrated shirt placement">
    <defs>
      <path id="tee" d="M237 38Q300 56 363 38L467 76Q489 82 499 104L584 234L487 282L475 249Q473 425 481 557Q300 567 119 557Q127 425 125 249L113 282L16 234L101 104Q111 82 133 76Z"/>
      <linearGradient id="shade">
        <stop stop-opacity=".18"/><stop offset=".09" stop-color="white" stop-opacity=".075"/>
        <stop offset=".18" stop-opacity=".21"/><stop offset=".205" stop-color="white" stop-opacity=".06"/>
        <stop offset=".32" stop-opacity=".02"/><stop offset=".6" stop-color="white" stop-opacity=".035"/>
        <stop offset=".78" stop-opacity=".08"/><stop offset=".82" stop-opacity=".28"/>
        <stop offset=".91" stop-color="white" stop-opacity=".05"/><stop offset="1" stop-opacity=".23"/>
      </linearGradient>
      <linearGradient id="collar" x2="0" y2="1">
        <stop stop-opacity=".55"/><stop offset="1" stop-opacity=".24"/>
      </linearGradient>
    </defs>
    <use href="#tee" fill="${fabric}"/>
    ${art}
    <use href="#tee" fill="url(#shade)"/>
    <g transform="${back ? 'translate(0 24) scale(1 .37)' : ''}">
    <path fill="url(#collar)" d="M237 38Q300 56 363 38C350 110 250 110 237 38"/>
    <path d="M231 40C247 120 353 120 369 40" fill="none" stroke="white" stroke-opacity=".08" stroke-width="10"/></g>
    <g fill="none" stroke="black" stroke-opacity=".3" stroke-width="1.4">
      <path d="M225 42C242 129 358 129 375 42M125 249Q145 121 115 86M475 249Q455 121 485 86"/>
      <path d="M120 545Q300 553 480 545M23 224L117 270M483 270L577 224" stroke-dasharray="2 1"/>
    </g>
    <path d="M120 547Q300 555 480 547M24 222L118 268M482 268L576 222" stroke="white" stroke-opacity=".15" fill="none" stroke-dasharray="2 1"/>
  </svg>`;
}
