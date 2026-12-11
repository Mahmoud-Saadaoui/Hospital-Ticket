import { useEffect, useRef } from "react";

// DESIGN.md §7: reveal [data-reveal] children once, when they scroll into view.
// Without IntersectionObserver (tests, old browsers) everything stays visible,
// because the hidden state only applies under the `.reveal-ready` class.
const useReveal = () => {
  const ref = useRef(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || typeof window.IntersectionObserver !== "function") return undefined;

    const observer = new window.IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.1 }
    );

    root.classList.add("reveal-ready");
    root.querySelectorAll("[data-reveal]:not(.is-revealed)").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  });

  return ref;
};

export default useReveal;
