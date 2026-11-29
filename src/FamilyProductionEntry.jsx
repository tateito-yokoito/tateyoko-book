import React, { useEffect, useState } from 'react';
import FamilyConnectionTest from './FamilyConnectionTest.jsx';
import FamilyBookFlow from './FamilyBookFlow.jsx';
import FamilyRecordingFlow from './FamilyRecordingFlow.jsx';
import FamilySharedStories from './FamilySharedStories.jsx';
import FamilySubjectStories from './FamilySubjectStories.jsx';
import FamilyPhotoUpload from './FamilyPhotoUpload.jsx';
import FamilyPrivacySettings from './FamilyPrivacySettings.jsx';
import FamilyStartingFlow from './FamilyStartingFlow.jsx';
import FamilyPhotoStoryFlow from './FamilyPhotoStoryFlow.jsx';
import FamilyThemeFlow from './FamilyThemeFlow.jsx';
import FamilyDeliverySettings from './FamilyDeliverySettings.jsx';
import { familyBookShelfHref, getBookProductionPhase, isActivePurchasedBook } from './lib/bookProductionEntry.js';

// Mounted only after the family app allowlist gate. Every workspace operation
// still uses the existing BOOK RPC and RLS checks for its selected project.
export default function FamilyProductionEntry({ client, projectId }) {
  const [readyProject, setReadyProject] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const verify = async () => {
      const { data, error } = await client.from('book_projects')
        .select('id,subject_person_id,family_id,access_status,status').eq('id',projectId).maybeSingle();
      if (error || !data) throw new Error('制作中のBOOKを確認できませんでした。');
      if (!isActivePurchasedBook(data)) {
        if (live) window.location.replace(familyBookShelfHref(data.subject_person_id,data.family_id));
        return;
      }
      const phase = await getBookProductionPhase(client,projectId);
      if (!live) return;
      if (phase !== 'producing') window.location.replace(familyBookShelfHref(data.subject_person_id,data.family_id));
      else setReadyProject(projectId);
    };
    if (projectId) void verify().catch(() => { if (live) setError('制作中のBOOKを確認できませんでした。'); });
    return () => { live = false; };
  }, [client,projectId]);
  if (!projectId || error) return <main className="fp-section"><p>{error || '作品を確認できませんでした。'}</p>
    <a href="/app">家族アプリへ</a></main>;
  if (readyProject !== projectId) return <p role="status">BOOKの制作状況を確認しています…</p>;
  return <FamilyConnectionTest client={client} allowProduction familyAppEntry selectedProjectId={projectId} returnDestination="家族アプリ"
    onOwnStory={() => location.assign('/?app=family_place')}
    renderBook={props => <FamilyBookFlow {...props} client={client}/>}
    renderRecording={({key,...props}) => <FamilyRecordingFlow key={key} {...props}/>}
    renderSharedStories={({workspace,api,onBack}) => <FamilySharedStories
      key={workspace.project_id} api={api} projectId={workspace.project_id} onBack={onBack}/>}
    renderSubjectStories={props => <FamilySubjectStories
      key={`${props.session.user.id}:${props.workspace.project_id}`} {...props}/>}
    renderSupporterPhoto={({workspace,api,onBack}) => <FamilyPhotoUpload
      key={workspace.project_id} api={api} projectId={workspace.project_id} onBack={onBack}/>}
    renderPrivacy={props => <FamilyPrivacySettings {...props}/>}
    renderStarting={props => <FamilyStartingFlow key={props.workspace.project_id} {...props}/>}
    renderSubjectPhoto={props => <FamilyPhotoStoryFlow key={props.workspace.project_id} {...props}/>}
    renderTheme={props => <FamilyThemeFlow key={props.workspace.project_id} {...props}/>}
    renderDelivery={props => <FamilyDeliverySettings key={props.workspace.project_id} {...props}/>}
  />;
}
