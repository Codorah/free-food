import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { COUNTRIES, type Country } from '../lib/phone';
import { cx } from './ui';

export const fieldCls =
  'w-full min-h-[52px] px-gutter-lg rounded-lg bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-outline-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container font-body text-body-lg';

/**
 * Country (flag + dial code) then the number. The country is a native <select>
 * laid over the flag box: the phone shows its own list, easy with one thumb.
 */
export default function PhoneField({
  country,
  onCountry,
  value,
  onChange,
  hint,
}: {
  country: Country;
  onCountry: (c: Country) => void;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={`${id}-num`} className="font-label text-label-md text-on-surface">
        Numéro de téléphone
      </label>
      <div className="flex gap-gutter-sm">
        <div className="relative shrink-0 flex items-center gap-1.5 min-h-[52px] pl-gutter-md pr-gutter-sm rounded-lg bg-surface-container-lowest border border-outline-variant focus-within:border-primary focus-within:ring-2 focus-within:ring-primary-container">
          <span aria-hidden className="text-[22px] leading-none">
            {country.flag}
          </span>
          <span aria-hidden className="font-body text-body-lg text-on-surface tabular-nums">
            +{country.dial}
          </span>
          <ChevronDown size={16} className="text-on-surface-variant" aria-hidden />
          <select
            aria-label={`Pays : ${country.name}`}
            value={country.iso}
            onChange={(e) => onCountry(COUNTRIES.find((c) => c.iso === e.target.value) ?? country)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          >
            {COUNTRIES.map((c) => (
              <option key={c.iso} value={c.iso}>
                {c.flag} {c.name} (+{c.dial})
              </option>
            ))}
          </select>
        </div>
        <input
          id={`${id}-num`}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={country.iso === 'TG' ? '90 12 34 56' : `${country.digits[0]} chiffres`}
          required
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={cx(fieldCls, 'min-w-0 tabular-nums')}
        />
      </div>
      {hint && (
        <span id={`${id}-hint`} className="font-body text-body-sm text-on-surface-variant">
          {hint}
        </span>
      )}
    </div>
  );
}
