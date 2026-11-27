import type { SVGProps } from "react";

export function SlkWordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 104 40" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M26 7H11Q5 7 5 13V15Q5 20 12 20H21Q28 20 28 26V28Q28 34 22 34H5M41 5V34H59M72 5V35M95 5L73 20L97 35"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
