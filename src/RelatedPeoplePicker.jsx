import React, { useState } from 'react';
import { orderRecordPeople } from './lib/familyRecordPeople.js';
import './family-record-shelf.css';

export default function RelatedPeoplePicker({ center, people, relations, groups, selected, onChange, disabled, compact, requiredId }) {
  const [view, setView] = useState('near');
  const [search, setSearch] = useState('');
  const ordered = orderRecordPeople(center, people, relations);
  const given = ordered.filter(person => selected.includes(person.id));
  const normalize = value => value.normalize('NFKC').replace(/\s/g,'').toLowerCase();
  const matches = ordered.filter(person => normalize(person.display_name).includes(normalize(search)));
  const assigned = new Set(groups.flatMap(group => group.person_ids));
  const sections = [
    ...groups.map(group => ({ ...group, people:matches.filter(person => group.person_ids.includes(person.id)) })),
    { id:'ungrouped', name:'グループに未分類', people:matches.filter(person => !assigned.has(person.id)) },
  ].filter(group => group.people.length);
  const peopleOptions = list => list.map(person => <label key={person.id}>
    <input type="checkbox" disabled={person.id === requiredId} checked={selected.includes(person.id)} onChange={event =>
      onChange(event.target.checked ? [...selected, person.id] : selected.filter(id => id !== person.id))}/>
    {person.display_name}{person.id === center.id && <small>この人物</small>}
  </label>);

  return <fieldset className="frs-people" disabled={disabled}>
    <legend>関連する人物</legend>
    <div className="frs-picked">{given.map(person => <span key={person.id}>{person.display_name}</span>)}</div>
    <details className="frs-person-picker" open={!compact}>
      <summary>人物を追加・変更</summary>
      <div className="frs-people-controls">
        <button type="button" aria-pressed={view === 'near'} onClick={() => setView('near')}>家系図で近い順</button>
        {groups.length > 0 && <button type="button" aria-pressed={view === 'groups'} onClick={() => setView('groups')}>家族グループ</button>}
      </div>
      {people.length > 5 && <input type="search" aria-label="名前で探す" placeholder="名前で探す"
        value={search} onChange={event => setSearch(event.target.value)}/>}
      <div className="frs-person-options">
        {view === 'near' ? peopleOptions(matches) : sections.map((group,index) => {
          const ids = group.people.map(person => person.id);
          const count = ids.filter(id => selected.includes(id)).length;
          return <details key={group.id} open={index === 0 || Boolean(search)}>
            <summary><strong>{group.name}</strong><small>{count} / {ids.length}人</small></summary>
            <label className="frs-group-check">
              <input type="checkbox" checked={count === ids.length}
                ref={input => { if (input) input.indeterminate = count > 0 && count < ids.length; }}
                onChange={event => onChange(event.target.checked
                  ? [...new Set([...selected, ...ids])] : selected.filter(id => id === requiredId || !ids.includes(id)))}/>
              {search ? '検索結果をまとめて選択' : 'グループをまとめて選択'}
            </label>
            {peopleOptions(group.people)}
          </details>;
        })}
        {matches.length === 0 && <p>該当する人物がいません。</p>}
      </div>
    </details>
  </fieldset>;
}
