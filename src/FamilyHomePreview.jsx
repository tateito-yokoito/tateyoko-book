import React from 'react';
import FamilyPlaceApp from './FamilyPlaceApp.jsx';
import { createPublicFamilyDemo } from './lib/familyPlacePublicDemo.js';
import { publicFamilyDemoTree, extendedPublicFamilyDemoTree } from './lib/familyTreeDemoData.js';

function previewDemo(large) {
  const initial = large ? extendedPublicFamilyDemoTree() : publicFamilyDemoTree();
  if (large) {
    const familyId = initial.people[0].family_id;
    const surnames = ['紡木','朝倉','水野','藤崎','黒沢'];
    for (let i = 0; initial.people.length < 124; i++) {
      const id = 'preview-relative-' + i;
      const parent = i < 9 ? 'self' : 'preview-relative-' + Math.floor((i - 9) / 3);
      initial.people.push({ id, family_id:familyId, display_name:surnames[i % surnames.length] + ' 親族' + (i + 1),
        birth_year:1990 + i % 30, gender:i % 2 ? 'female' : 'male' });
      initial.relations.push({ id:'preview-relation-'+i, family_id:familyId, person_a_id:parent,
        person_b_id:id, relation_type:'parent_child' });
    }
  }
  const key = 'tateyoko.familyHomePreview.' + (large ? 'large' : 'small');
  const demo = createPublicFamilyDemo(() => structuredClone(initial),key);
  const groupsKey = key + '.groups';
  const presets = [
    { id:'home', name:'我が家', is_initial:true, person_ids:['self','spouse','child'] },
    { id:'parents', name:'実家', is_initial:false, person_ids:['father','mother',...(large ? ['fathers-father','fathers-mother'] : [])] },
    ...(large ? [
      { id:'extended', name:'父方の親戚', person_ids:initial.people.filter(p => p.id.startsWith('preview-relative-')).slice(0,45).map(p => p.id) },
      { id:'maternal', name:'母方の親戚', person_ids:initial.people.filter(p => p.id.startsWith('preview-relative-')).slice(45,82).map(p => p.id) },
    ] : []),
  ];
  const existingRpc = demo.client.rpc.bind(demo.client);
  const read = () => JSON.parse(sessionStorage.getItem(groupsKey) || 'null') || structuredClone(presets);
  demo.client.rpc = async (name,args) => {
    if (!['list_family_home_groups','list_family_sharing_groups','set_family_home_group_person',
      'create_family_sharing_group','manage_family_sharing_group'].includes(name)) return existingRpc(name,args);
    try {
      const groups = read();
      if (name.startsWith('list_')) return { data:groups.map(group => ({ ...group, is_admin:true,
        members:[{ id:'demo-user', name:'紡木 誠', is_admin:true }] })), error:null };
      const group = groups.find(item => item.id === args.input_group);
      if (name === 'create_family_sharing_group') groups.push({ id:crypto.randomUUID(), name:args.input_name, person_ids:[] });
      if (name === 'set_family_home_group_person') {
        const ids = new Set(group.person_ids);
        if (args.input_show) ids.add(args.input_person); else ids.delete(args.input_person);
        group.person_ids = [...ids];
      }
      if (name === 'manage_family_sharing_group') {
        if (args.input_action !== 'rename') return { error:new Error('体験用アカウントは、グループから退出できません。') };
        group.name = args.input_name;
      }
      sessionStorage.setItem(groupsKey,JSON.stringify(groups));
      return { data:null,error:null };
    } catch (error) { return { data:null,error }; }
  };
  return demo;
}

const large = new URLSearchParams(location.search).get('family_home_preview') === 'large';
const demo = previewDemo(large);

export default function FamilyHomePreview() {
  return <FamilyPlaceApp publicDemo demo={demo} homePreview/>;
}
