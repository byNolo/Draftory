// Original scalable ballpark print. The field is decorative.
export default function Ballpark() {
  return (
    <svg
      className="ballpark"
      aria-hidden="true"
      viewBox="0 0 640 620"
      fill="none"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#76b5ad" />
          <stop offset=".65" stopColor="#f6d093" />
          <stop offset="1" stopColor="#fa8751" />
        </linearGradient>
        <pattern
          id="windows"
          width="10"
          height="13"
          patternUnits="userSpaceOnUse"
        >
          <rect width="4" height="6" fill="#f6d093" opacity=".5" />
        </pattern>
        <pattern
          id="bulbs"
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="6" cy="6" r="4.4" fill="#fff6d0" />
        </pattern>
        <pattern
          id="seats"
          width="16"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 2h6m2 6h6" stroke="#eec385" strokeWidth="3" />
        </pattern>
        <g id="stand">
          <path
            d="M87 319l15-199h7l16 199M94 260l24-40-20-30 14-28M117 260l-22-40 18-30-14-28"
            stroke="#103f39"
            strokeWidth="5"
          />
          <rect x="54" y="84" width="102" height="54" rx="3" fill="#103f39" />
          <path d="M57 87h96v48H57z" fill="url(#bulbs)" />
          <path d="M0 199l172 65h148v117H0z" fill="#194641" />
          <path
            d="M0 208l172 65h148v18H172L0 233zM0 257l172 50h148v26H172L0 289z"
            fill="url(#seats)"
          />
          <path
            d="M0 243l172 54h148M0 199l172 65h148"
            stroke="#ffb56f"
            strokeWidth="5"
          />
          <path d="M165 322V173" stroke="#fbd267" strokeWidth="4" />
          <path d="M0 310l167 33h153v20H167L0 332z" fill="#0a302f" />
        </g>
        <clipPath id="arch">
          <path d="M0 620V307a320 303 0 0 1 640 0v313z" />
        </clipPath>
      </defs>
      <g clipPath="url(#arch)">
        <path fill="url(#sky)" d="M0 0h640v400H0z" />
        <circle cx="320" cy="173" r="118" fill="#fff1b9" />
        <path
          stroke="#fff5d9"
          strokeWidth="5"
          d="M17 151h193m215-40h201M65 167h98m212-70h106m-58 41h128"
        />
        <path
          fill="#b47352"
          d="M93 285V214h42v-32h41v30h35v-82h34v55h38v49h50v-89h42v51h70v-45h37v50h31v80z"
        />
        <path
          fill="#396058"
          d="M120 271v-52h73v-56h36v57h34v-40h28v35h76v-55h30v-32h12v32h17v60h41v-33h29v86z"
        />
        <path
          fill="url(#windows)"
          d="M196 170h27v60h-27zM376 166h44v72h-44zM469 194h25v54h-25z"
        />
        <use href="#stand" />
        <use href="#stand" transform="translate(640) scale(-1 1)" />
        <path d="M320 240V107" stroke="#153e36" strokeWidth="4" />
        <path d="M322 108l74 16-74 17z" fill="#cd4929" />
        <rect
          x="235"
          y="216"
          width="170"
          height="112"
          fill="#0e342f"
          stroke="#f8dfaa"
          strokeWidth="4"
        />
        <text
          x="320"
          y="255"
          textAnchor="middle"
          fontSize="19"
          letterSpacing="4"
          fontWeight="900"
          fill="#f8dfaa"
        >
          DRAFTORY
        </text>
        <path d="M251 269h138" stroke="#f8dfaa" />
        <path fill="url(#bulbs)" d="M252 279h48v24h-48zm84 0h48v24h-48z" />
        <path d="M0 620V356Q320 305 640 356v264z" fill="#448664" />
        <path
          d="M0 377Q320 335 640 377v22Q320 353 0 399zm0 50Q320 377 640 427v32Q320 403 0 459zm0 75Q320 428 640 502v44Q320 465 0 546zm0 100Q320 502 640 602v20H0z"
          fill="#2c755a"
        />
        <path d="M-20 335L320 556 660 335" stroke="#cd7543" strokeWidth="24" />
        <path
          d="M320 556L137 437Q320 325 503 437Z"
          stroke="#cd7543"
          strokeWidth="24"
          fill="#cc7345"
        />
        <path
          d="M320 400L471 458 320 556 169 458Z"
          fill="#40825d"
          stroke="#d58049"
          strokeWidth="27"
        />
        <path
          d="M-20 335L320 556 660 335M320 556l-89 70m89-70 89 70"
          stroke="#ffedbd"
          strokeWidth="4"
        />
        <ellipse cx="320" cy="466" rx="44" ry="14" fill="#d8824b" />
        <path stroke="#fff4d9" strokeWidth="4" d="M308 465h24" />
        {[
          [320, 400],
          [169, 458],
          [471, 458],
          [320, 555],
        ].map(([x, y]) => (
          <path
            key={x + '-' + y}
            transform={`translate(${x} ${y})`}
            d="M0-7l13 7L0 7-13 0z"
            fill="#fff6d9"
          />
        ))}
      </g>
    </svg>
  );
}
