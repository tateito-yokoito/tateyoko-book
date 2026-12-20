import React from 'react';

export default function FamilyRecordTimelineTargets({ enabled, people, selected, onToggle, onChange }) {
  return <>
    <label className="frs-timeline-option">
      <input type="checkbox" checked={enabled} onChange={event => onToggle(event.target.checked)}/>
      年表にも表示する
    </label>
    {enabled && <fieldset className="frs-timeline-targets" aria-label="掲載する年表">
      {people.map(person => <label className="frs-timeline-option" key={person.id}>
        <input type="checkbox" checked={selected.includes(person.id)} onChange={event => onChange(event.target.checked
          ? [...selected,person.id] : selected.filter(id => id!==person.id))}/>
        {person.display_name}さんの年表
      </label>)}
      {!selected.length && <p className="frs-help">掲載する年表を選んでください。</p>}
    </fieldset>}
  </>;
}
