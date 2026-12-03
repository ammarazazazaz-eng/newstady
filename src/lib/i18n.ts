import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DateFormatPreference, LanguageCode } from '../types/studymate';
import { en } from '../locales/en';
import { ar } from '../locales/ar';
import { fr } from '../locales/fr';

export const COUNTRIES = [
  { code: 'YE', name: 'Yemen', flag: '🇾🇪', community: 'Yemeni Students', region: 'Middle East' },
  { code: 'TN', name: 'Tunisia', flag: '🇹🇳', community: 'Tunisian Students', region: 'North Africa' },
  { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', community: 'Saudi Students', region: 'Middle East' },
  { code: 'EG', name: 'Egypt', flag: '🇪🇬', community: 'Egyptian Students', region: 'North Africa' },
  { code: 'MA', name: 'Morocco', flag: '🇲🇦', community: 'Maghreb Students', region: 'North Africa' },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', community: 'Gulf Scholars', region: 'Middle East' },
  { code: 'JO', name: 'Jordan', flag: '🇯🇴', community: 'Levant Scholars', region: 'Middle East' },
  { code: 'DZ', name: 'Algeria', flag: '🇩🇿', community: 'Maghreb Students', region: 'North Africa' },
  { code: 'FR', name: 'France', flag: '🇫🇷', community: 'French-speaking Students', region: 'Europe' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', community: 'Global Scholars', region: 'Europe' },
  { code: 'US', name: 'United States', flag: '🇺🇸', community: 'Global Scholars', region: 'North America' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', community: 'North America Scholars', region: 'North America' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪', community: 'European Scholars', region: 'Europe' },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾', community: 'Asia-Pacific Scholars', region: 'Asia-Pacific' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵', community: 'Asia-Pacific Scholars', region: 'Asia-Pacific' },
  { code: 'GLOBAL', name: 'International', flag: '🌍', community: 'Global Scholars', region: 'Global' },
] as const;

export const REGIONS = [
  'Global',
  'Middle East',
  'North Africa',
  'Europe',
  'North America',
  'Asia-Pacific',
  'Latin America',
] as const;

export const REGIONAL_COMMUNITIES = [
  'Yemeni Students',
  'Tunisian Students',
  'Saudi Students',
  'Egyptian Students',
  'Maghreb Students',
  'Gulf Scholars',
  'Levant Scholars',
  'French-speaking Students',
  'European Scholars',
  'North America Scholars',
  'Asia-Pacific Scholars',
  'Global Scholars',
] as const;

export const DATE_FORMATS: Array<{ value: DateFormatPreference; label: string }> = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (31/12/2026)' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY (12/31/2026)' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (2026-12-31)' },
];

export function getCountryFlag(countryName?: string): string {
  if (!countryName) return '🌍';
  const match = COUNTRIES.find(
    (c) => c.name.toLowerCase() === countryName.toLowerCase() || c.code.toLowerCase() === countryName.toLowerCase()
  );
  return match ? match.flag : '🌍';
}

export function formatLocalizedDate(
  dateInput: Date | string | number,
  lang: LanguageCode,
  dateFormat: DateFormatPreference = 'DD/MM/YYYY'
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';

  const locale = lang === 'ar' ? 'ar-EG' : lang === 'fr' ? 'fr-FR' : 'en-US';
  const timePart = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();

  let datePart = `${day}/${month}/${year}`;
  if (dateFormat === 'MM/DD/YYYY') {
    datePart = `${month}/${day}/${year}`;
  } else if (dateFormat === 'YYYY-MM-DD') {
    datePart = `${year}-${month}-${day}`;
  }

  return `${datePart} · ${timePart}`;
}

export function formatLocalizedNumber(num: number, lang: LanguageCode): string {
  const locale = lang === 'ar' ? 'ar-EG' : lang === 'fr' ? 'fr-FR' : 'en-US';
  return new Intl.NumberFormat(locale).format(num);
}

const initialLang = ((): LanguageCode => {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem('studymate_lang');
  return saved === 'ar' || saved === 'fr' || saved === 'en' ? saved : 'en';
})();

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      ar: { translation: ar },
      fr: { translation: fr },
    },
    lng: initialLang,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;

// Legacy convenience helper mapping short keys or nested keys cleanly
export function t(lang: LanguageCode, key: string): string {
  if (i18n.isInitialized) {
    const fixed = i18n.getFixedT(lang);
    return fixed(key);
  }
  return key;
}
