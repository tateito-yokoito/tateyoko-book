import React, {useMemo} from 'react';
import {useBookRecordPhotos} from './BookRecordPhotoPicker.jsx';
import {PhotoCorrectionFlow} from './App.jsx';
import {createFamilyPhotoSaver} from './lib/familyPhoto.js';

export default function FamilyPhotoUpload({api, projectId, client, workspace, session, recordFamilyId, onBack}) {
  const recordPhotos = useBookRecordPhotos(client,session?.user.id,recordFamilyId,workspace?.person_id);
  const save = useMemo(() => createFamilyPhotoSaver(api, projectId), [api, projectId]);
  return <PhotoCorrectionFlow open awaitCompletion recordPhotos={recordPhotos} onComplete={save} onClose={onBack}/>;
}
