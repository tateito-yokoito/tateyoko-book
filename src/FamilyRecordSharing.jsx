import React,{useId} from 'react';
import { GitFork, LockKeyhole, Users } from 'lucide-react';

const icons = { tree:GitFork, group:Users, private:LockKeyhole };
export const recordScopeLabels = { tree:'家系図参加者', group:'家族グループ', private:'非公開' };

export function RecordScopeIcon({ scope, size = 17 }) {
  const Icon = icons[scope];
  return Icon ? <Icon size={size} aria-hidden="true"/> : null;
}

export default function FamilyRecordSharing({ value, onChange, groups, onSave, onClose, label,
  help, saving, canEdit = true, recommendGroup = false, scopeLegend = '共有する相手' }) {
  const radioGroup = useId();
  const selectedGroups = groups.filter(group=>value.groupIds.includes(group.id));
  return <section className="frs-sharing" aria-label={label}>
    <h3>{label}</h3>
    {help && <p className="frs-help">{help}</p>}
    {!canEdit ? <p><RecordScopeIcon scope={value.scope}/> {recordScopeLabels[value.scope]}
      {selectedGroups.length > 0 && `（${selectedGroups.map(group=>group.name).join('・')}）`}</p> : <fieldset disabled={saving} aria-label={scopeLegend ? undefined : label}>
      {scopeLegend && <legend className="frs-help">{scopeLegend}</legend>}
      {Object.entries(recordScopeLabels).map(([scope,text]) => <React.Fragment key={scope}>
        <label>
          <input type="radio" name={radioGroup} value={scope} checked={value.scope===scope}
            disabled={scope==='group' && !groups.some(group=>group.can_select) && !value.groupIds.length}
            onChange={() => onChange({ scope, groupIds:scope==='group' ? value.groupIds : [] })}/>
          <RecordScopeIcon scope={scope}/> {text}{scope==='group' && recommendGroup && <small>おすすめ</small>}
        </label>
        {scope==='group' && value.scope==='group' && <div role="group" aria-label="共有する家族グループ">
          {groups.map(group => <label key={group.id} className="frs-sharing-group">
            <input type="checkbox" checked={value.groupIds.includes(group.id)}
              disabled={!group.can_select && !value.groupIds.includes(group.id)}
              onChange={event=>onChange({ scope:'group', groupIds:event.target.checked
                ? [...value.groupIds,group.id] : value.groupIds.filter(id=>id!==group.id) })}/>{group.name}
          </label>)}
        </div>}
      </React.Fragment>)}
    </fieldset>}
    {onSave && <div className="frs-save-actions">
      <button type="button" className="frs-secondary" onClick={onClose} disabled={saving}>閉じる</button>
      {canEdit && <button type="button" className="frs-primary" onClick={onSave}
        disabled={saving || (value.scope==='group' && !value.groupIds.length)}>保存する</button>}
    </div>}
  </section>;
}
