import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { inputClassName?: string };

/**
 * Password field with an eye button that shows or hides what was typed
 * (sign in, register, invite, reset). The button is a normal button in the tab
 * order and says what it does for screen readers.
 */
export function PasswordInput({ inputClassName, className, ...props }: Props) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const label = visible ? t("auth.hidePassword", "Hide password") : t("auth.showPassword", "Show password");
  return (
    <div className={`relative ${className ?? ""}`}>
      <input
        {...props}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={`${inputClassName ?? ""} pr-11`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={label}
        aria-pressed={visible}
        title={label}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted-foreground hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marine/50 cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
