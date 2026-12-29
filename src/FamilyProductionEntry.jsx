import {ownerWorkspace} from './lib/ownerWorkspace.js';
import BookLoading from './BookLoading.jsx';
import StudioPreparationNotice, { isStudioPreparing } from './StudioPreparationNotice.jsx';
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
import App from './App.jsx';
import { familyBookShelfHref, getBookProductionPhase, isActivePurchasedBook, loadBookProductionProject } from './lib/bookProductionEntry.js';

// Mounted only after the family app allowlist gate. Every workspace operation
// still uses the existing BOOK RPC and RLS checks for its selected project.
export default function FamilyProductionEntry({ client:source, projectId, returnHref }) {
  const client=React.useMemo(()=>ownerWorkspace(source,projectId),[source,projectId]);
  const [readyProject, setReadyProject] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const verify = async () => {
      const project = await loadBookProductionProject(client,projectId);
      const shelf = returnHref || familyBookShelfHref(project.subject_person_id,project.family_id);
      if (!source.operator && project.access_status==='paid' && project.production_method_v2==='interview_staff') {
        const { data:stage, error:stageError } = await client.rpc('studio_status',{pid:projectId});
        if (!stageError && isStudioPreparing(stage)) {
          if (live) setReadyProject({id:projectId,shelf,preparing:true});
          return;
        }
      }
      if (!isActivePurchasedBook(project) || await getBookProductionPhase(client,projectId) !== 'producing') {
        if (live) window.location.replace(shelf);
        return;
      }
      const { data: journey, error: journeyError } = await client.rpc('family_journey',{ p:projectId });
      if (!journeyError && journey?.project_id === projectId && ['subject','supporter'].includes(journey.role)) {
        const {data:auth,error:authError}=await client.auth.getSession();
        if (authError) throw authError;
        const actorId=auth.session?.user.id;
        let supportRole;
        if (journey.role==='supporter') {
          const {data:roles,error:roleError}=await client.rpc('list_supported_story_projects');
          if(roleError)throw roleError;
          const membership=roles?.find(row=>row.book_project_id===projectId);
          supportRole=membership?.support_role;
          if (actorId && actorId===project.owner_user_id) supportRole='facilitator';
        }
        if (live) setReadyProject({ id:projectId,shelf,legacy:false,familyId:project.family_id,supportRole,deliveryAllowed: project.owner_user_id === actorId || supportRole === 'facilitator' });
        return;
      }
      const { data: supported,error } = await client.rpc('list_supported_story_projects');
      if (error || !supported?.some(item => item.book_project_id === projectId))
        throw error || new Error('このBOOKの制作権限を確認できませんでした。');
      if (live) setReadyProject({ id:projectId,shelf,legacy:true });
    };
    const refresh = () => {
      if (projectId) void verify().catch(() => { if (live) setError('制作中のBOOKを確認できませんでした。'); });
    };
    refresh();
    window.addEventListener('focus',refresh);
    return () => { live = false; window.removeEventListener('focus',refresh); };
  }, [client,source.operator,projectId,returnHref]);
  if (!projectId || error) return <main className="fp-section"><p>{error || '作品を確認できませんでした。'}</p>
    <a href={returnHref || '/app'}>家族アプリへ</a></main>;
  if (readyProject?.id !== projectId) return <BookLoading/>;
  if (readyProject.preparing) return <main className="book-loading">
    <StudioPreparationNotice heading="h1"/>
    <a href={readyProject.shelf}>家族アプリへ</a>
  </main>;
  if (readyProject.legacy) return <App familyManagedBookId={projectId} familyManagedBookHref={readyProject.shelf}/>;
  return <FamilyConnectionTest client={client} allowProduction familyAppEntry supportRole={readyProject.supportRole} deliveryAllowed={readyProject.deliveryAllowed} selectedProjectId={projectId} returnDestination="家族アプリ"
    returnHref={readyProject.shelf} onOwnStory={() => location.assign(readyProject.shelf)}
    renderBook={props => <FamilyBookFlow {...props} client={client} finishedBookHref={readyProject.shelf} recordFamilyId={readyProject.familyId}/>}
    renderRecording={({key,...props}) => <FamilyRecordingFlow key={key} {...props} recordFamilyId={readyProject.familyId}/>}
    renderSharedStories={({workspace,api,onBack}) => <FamilySharedStories
      key={workspace.project_id} api={api} projectId={workspace.project_id} onBack={onBack}/>}
    renderSubjectStories={props => <FamilySubjectStories recordFamilyId={readyProject.familyId}
      key={`${props.session.user.id}:${props.workspace.project_id}`} {...props}/>}
    renderSupporterPhoto={({workspace,api,session,onBack}) => <FamilyPhotoUpload
      key={workspace.project_id} client={client} workspace={workspace} session={session} recordFamilyId={readyProject.familyId}
      api={api} projectId={workspace.project_id} onBack={onBack}/>}
    renderPrivacy={props => <FamilyPrivacySettings {...props}/>}
    renderStarting={props => <FamilyStartingFlow key={props.workspace.project_id} {...props}/>}
    renderSubjectPhoto={props => <FamilyPhotoStoryFlow recordFamilyId={readyProject.familyId} key={props.workspace.project_id} {...props}/>}
    renderTheme={props => <FamilyThemeFlow key={props.workspace.project_id} {...props}/>}
    renderDelivery={props => <FamilyDeliverySettings key={props.workspace.project_id} {...props}/>}
  />;
}
