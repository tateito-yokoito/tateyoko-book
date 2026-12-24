import React from 'react';

export const studioPreparationTitle = '歩みや想いを、少しずつ形にしています。';
export const isStudioPreparing = stage => stage === 'editing' || stage === 'ready';

export default function StudioPreparationNotice({ heading: Heading = 'h3' }) {
  return <>
    <Heading>{studioPreparationTitle}</Heading>
    <p>お届けまで、もう少しお待ちください。</p>
  </>;
}
