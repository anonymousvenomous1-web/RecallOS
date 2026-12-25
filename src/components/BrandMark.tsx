export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="13.25" stroke="#331920" strokeWidth="1.1" />
      <path
        d="M16 4.5C22.3513 4.5 27.5 9.64873 27.5 16C27.5 20.69 24.69 24.72 20.66 26.52"
        stroke="#7A1026"
        strokeWidth="1.6"
        strokeLinecap="square"
      />
      <path
        d="M11.34 5.48C7.31 7.28 4.5 11.31 4.5 16C4.5 22.3513 9.64873 27.5 16 27.5"
        stroke="#C9A694"
        strokeWidth="1.2"
        strokeLinecap="square"
      />
      <path
        d="M12.2 21.5V10.5H16.6C18.55 10.5 19.8 11.65 19.8 13.45C19.8 15.1 18.65 16.25 16.75 16.35L20.1 21.5"
        stroke="#F2EAE5"
        strokeWidth="1.35"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}
