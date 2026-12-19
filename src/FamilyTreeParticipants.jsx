import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import './family-tree-participants.css';

const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle:'long', timeZone:'Asia/Tokyo' });

export default function FamilyTreeParticipants({ client, familyId, people, onOpenPerson }) {
  const [participants, setParticipants] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const { data, error } = await client.rpc('read_family_tree_participants', { input_family:familyId });
        if (error) throw error;
        if (current) setParticipants(data);
      } catch {
        if (current) setFailed(true);
      }
    }
    load();
    return () => { current = false; };
  }, [client, familyId, attempt]);

  const peopleById = new Map(people.map(person => [person.id,person]));
  return <section className="fp-section fp-participants" aria-labelledby="fp-participants-title">
    <h1 id="fp-participants-title">この家系図の参加者</h1>
    {failed ? <div className="fp-card fp-form">
      <p role="status">参加者を読み込めませんでした。</p>
      <button type="button" className="fp-outline" onClick={() => {
        setFailed(false);
        setAttempt(value => value + 1);
      }}>再読み込み</button>
    </div> : !participants ? <p role="status">参加者を読み込んでいます。</p> : <>
      <p className="fp-note">{participants.length}人</p>
      {participants.length === 0 ? <p>表示できる参加者はいません。</p> :
        <ul className="fp-participant-list fp-card">
          {participants.map(member => {
            const person = peopleById.get(member.person_id);
            return <li key={member.entry_id}>
              <details>
                <summary>
                  <span className="fp-participant-avatar" aria-hidden="true"><FamilyAvatar person={person}/></span>
                  <span className="fp-participant-name">
                    <strong>{person?.display_name || (member.is_self ? '自分' : '参加者')}</strong>
                    {(member.is_self || member.is_creator) && <small>
                      {[member.is_self && '自分',member.is_creator && '作成者'].filter(Boolean).join('・')}
                    </small>}
                  </span>
                  <ChevronDown aria-hidden="true"/>
                </summary>
                <div className="fp-participant-details">
                  <dl>
                    <dt>参加日</dt><dd>{member.joined_at ?
                      <time dateTime={member.joined_at}>{dateFormat.format(new Date(member.joined_at))}</time> : '記録なし'}</dd>
                    <dt>招待した人</dt><dd>{member.is_creator ? '家系図を作成' : member.inviter_name || '記録なし'}</dd>
                    <dt>家族グループ</dt><dd>{member.group_names.length ?
                      <ul className="fp-participant-groups">{member.group_names.map((name,index) => <li key={index}>{name}</li>)}</ul>
                      : '表示できる所属グループなし'}</dd>
                  </dl>
                  {person && <button type="button" className="fp-outline" onClick={() => onOpenPerson(person.id)}>
                    人物ページを開く<ChevronRight aria-hidden="true"/>
                  </button>}
                </div>
              </details>
            </li>;
          })}
        </ul>}
    </>}
  </section>;
}
