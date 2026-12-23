export function BrandMark({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="10" fill="#0F172A" />
      <path
        d="M11 14.5C11 13.1193 12.1193 12 13.5 12H26.5C27.8807 12 29 13.1193 29 14.5V26.5C29 27.8807 27.8807 29 26.5 29H13.5C12.1193 29 11 27.8807 11 26.5V14.5Z"
        fill="#1E293B"
        stroke="#7C3AED"
        strokeWidth="1.75"
      />
      <path
        d="M14.5 17.5H25.5M14.5 21.5H21.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="24.5" cy="23.5" r="2.5" fill="#8B5CF6" />
    </svg>
  );
}
