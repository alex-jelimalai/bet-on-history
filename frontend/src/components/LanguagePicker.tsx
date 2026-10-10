import { LANGS, setLang, useLang, useT, type Lang } from '../i18n';

/* Each language is listed under its own name, so a reader can find theirs
   whatever language the page is in now. */
export function LanguagePicker() {
  const t = useT();
  const current = useLang();
  return (
    <select className="select lang-select" aria-label={t.common.language} value={current}
      onChange={(e) => setLang(e.target.value as Lang)}>
      {LANGS.map((l) => <option key={l.id} value={l.id} lang={l.tag}>{l.messages.langName}</option>)}
    </select>
  );
}
