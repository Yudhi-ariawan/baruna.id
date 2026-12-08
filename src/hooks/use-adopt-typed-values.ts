import { useEffect } from "react";

/**
 * A form rendered on the server can be typed into before its JavaScript has loaded
 * (slow Wi-Fi in a training room). React then hydrates with empty state while the
 * boxes still show the text, so the form sends empty values: sign-in answered
 * "missing email or phone" although the e-mail was visible (automated gladi, 8 Des).
 *
 * On mount, copy whatever is already in the given inputs (by element id) into state.
 * Runs once: a form mounted later (switching between forms) finds empty boxes and
 * changes nothing. A checked checkbox is reported as "true".
 */
export function useAdoptTypedValues(fields: Record<string, (value: string) => void>) {
  useEffect(() => {
    for (const [id, set] of Object.entries(fields)) {
      const el = document.getElementById(id);
      if (!(el instanceof HTMLInputElement)) continue;
      if (el.type === "checkbox") {
        if (el.checked) set("true");
      } else if (el.value) {
        set(el.value);
      }
    }
    // Only the values present at hydration matter; later typing goes through onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
