/** Maya's own drawing, used until someone chooses a photo. Her top follows the chosen colour. */
export function MayaPortrait() {
  return <svg className="maya-portrait" viewBox="0 0 96 96" role="img" aria-label="Maya">
    <rect width="96" height="96" fill="#f4d8cb"/>
    <path d="M48 11C29 11 20 25 20 44c0 14-5 20-4 31 1 8 9 11 16 11h33c8 0 15-4 15-12 0-10-4-16-4-30 0-19-9-33-28-33Z" fill="#3b2228"/>
    <path d="M12 98c1-15 13-20 28-23h16c15 3 27 8 28 23Z" fill="var(--fill)"/>
    <path d="M40 58h16v16c0 5-4 9-8 9s-8-4-8-9Z" fill="#c98867"/>
    <path d="M30 41c0-14 8-21 18-21s18 7 18 21c0 15-9 26-18 26S30 56 30 41Z" fill="#e0a585"/>
    <path d="M55 17c-6 13-15 19-26 27-2-15 5-28 19-28 13 0 21 12 19 29-7-6-11-15-12-28Z" fill="#3b2228"/>
    <g fill="none" stroke="#3b2228" strokeLinecap="round" strokeWidth="1.8">
      <path d="M36.5 41.5c1.5-1.3 4-1.3 5.5-.2M54 41.3c1.5-1.1 4-1.1 5.5.2"/>
      <path d="M43 57.5c2.5 3.2 7.5 3.2 10 0" stroke="#8d3a35" strokeWidth="2"/>
      <path d="M48.3 48.5c.8 1.6.5 2.7-.9 2.9" stroke="#b87355" strokeWidth="1.5"/>
    </g>
    <circle cx="39.3" cy="46.3" r="2.2" fill="#3b2228"/><circle cx="56.7" cy="46.3" r="2.2" fill="#3b2228"/>
    <circle cx="35.5" cy="53" r="3.2" fill="#d98a72" opacity=".55"/><circle cx="60.5" cy="53" r="3.2" fill="#d98a72" opacity=".55"/>
  </svg>;
}
