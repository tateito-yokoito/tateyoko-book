import React, {useEffect, useRef, useState} from 'react';
import { hasKanji, kanaFieldForName, normalizeKanaReading,
  knownFamilyReading, dictionaryNameReading } from './lib/nameReading.js';

export default function PersonNameFields({ value, onChange, people = [], firstRegistration = false, showMaidenName = !firstRegistration, parts = "all", initialAutoFields = [], nameMaxLength = 100, requireName = false, requireKana = false }) {
  const revisions = useRef({});
  useEffect(() => () => { revisions.current = {}; }, []);
  const nextRevision = key => (revisions.current[key] = Symbol(key));
  const readingRef = useRef({});
  const imeEligibleRef = useRef({});
  const composingRef = useRef({});
  const [autoFields, setAutoFields] = useState(() => new Set(initialAutoFields));
  const rememberReading = (key, text) => {
    const reading = normalizeKanaReading(text);
    if (reading) readingRef.current[key] = reading;
  };
  const markAuto = (key, enabled) => setAutoFields(previous => {
    const next = new Set(previous);
    if (enabled) next.add(key); else next.delete(key);
    return next;
  });
  const changeName = (key, name) => {
    const kanaKey = kanaFieldForName(key);
    const revision = nextRevision(kanaKey);
    if (!composingRef.current[key] && name !== value[key]) readingRef.current[key] = '';
    rememberReading(key, name);
    const observed = readingRef.current[key] || '';
    const known = knownFamilyReading(people, key, name);
    const candidate = normalizeKanaReading(name) || known || observed;
    const editable = !value[kanaKey]?.trim() || autoFields.has(kanaKey);
    const next = { ...value, [key]:name };
    if (editable && parts !== "basic") {
      next[kanaKey] = candidate;
      markAuto(kanaKey, Boolean(candidate));
    }
    onChange(next);
    if (parts === "basic" || !editable || known || !hasKanji(name)) return;
    // Some keyboards report only a prefix before committing the whole kanji name.
    void dictionaryNameReading(key,name).then(reading => {
      if (!reading || revisions.current[kanaKey] !== revision) return;
      if (observed && !reading.startsWith(observed)) return;
      markAuto(kanaKey,true);
      onChange(current => current[key] === name ? { ...current, [kanaKey]:reading } : current);
    }).catch(() => {});
  };
  const field = (label, key, autoComplete) => {
    const nameField = Boolean(kanaFieldForName(key));
    return <label>{label}<input maxLength={nameField ? nameMaxLength : 100} autoComplete={autoComplete}
      required={(requireName && (key === 'family_name' || key === 'given_name')) ||
        (requireKana && (key === 'family_name_kana' || key === 'given_name_kana'))}
      value={value?.[key] || ''} onChange={event => {
        if (nameField) changeName(key,event.target.value);
        else { nextRevision(key); markAuto(key,false); onChange({ ...value, [key]:event.target.value }); }
      }} onCompositionStart={nameField ? () => {
        composingRef.current[key] = true;
        imeEligibleRef.current[key] = !hasKanji(value?.[key]);
        readingRef.current[key] = normalizeKanaReading(value?.[key]);
      } : undefined}
      onInput={nameField ? event => {
        if (composingRef.current[key] && imeEligibleRef.current[key])
          rememberReading(key, event.currentTarget.value);
      } : undefined}
      onCompositionUpdate={nameField ? event => {
        if (imeEligibleRef.current[key]) rememberReading(key, event.data);
      } : undefined}
      onCompositionEnd={nameField ? event => {
        // A keyboard can commit the final text without another input event.
        // Existing kanji only limit reading suggestions, not the name edit.
        const committed = event.currentTarget.value;
        if (imeEligibleRef.current[key] || committed !== (value[key] ?? '')) {
          changeName(key,committed);
        }
        composingRef.current[key] = false;
        imeEligibleRef.current[key] = false;
      } : undefined}
      onBlur={nameField ? () => { readingRef.current[key] = ''; } : undefined}/>
    </label>;
  };
  const readingNote = <small className="fp-reading-note">※ふりがな候補は修正可能。</small>;
  return <>
    {parts !== "details" && <div className="fp-name-fields">
      {field(firstRegistration ? (requireName ? '姓（必須）' : '姓（任意）') : '姓', 'family_name', 'family-name')}
      {field(firstRegistration ? (requireName ? '名（必須）' : '名（任意）') : '名', 'given_name', 'given-name')}
    </div>}
    {firstRegistration && !requireName && <p className="fp-note fp-onboarding-name-note">名前はあとから入力できます。ニックネームも使えます。</p>}
    {parts !== "basic" && <div className="fp-name-group">
      <div className="fp-name-fields">
        {field('姓のふりがな', 'family_name_kana')}
        {field('名のふりがな', 'given_name_kana')}
      </div>
      {(autoFields.has('family_name_kana') || autoFields.has('given_name_kana')) && readingNote}
    </div>}
    {parts !== "basic" && showMaidenName && <div className="fp-name-group">
      <div className="fp-name-fields">
        {field('旧姓', 'maiden_name')}
        {field('旧姓のふりがな', 'maiden_name_kana')}
      </div>
      {autoFields.has('maiden_name_kana') && readingNote}
    </div>}
  </>;
}
