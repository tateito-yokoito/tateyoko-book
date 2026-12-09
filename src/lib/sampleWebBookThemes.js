import { STORY_THEMES } from './storyThemes.js';

const sampleOrdersByTheme = {
  ty_theme_childhood: [4, 2],
  ty_theme_youth: [5],
  ty_theme_likes: [1],
  ty_theme_work: [7, 9, 11],
  ty_theme_family: [12, 13, 14, 15, 16],
  ty_theme_turning_points: [6, 8, 20],
  ty_theme_now_future: [3, 10, 17, 18, 19, 21],
};

// Keep the publication's item order for media lookup. Only the demo view has
// its own reading order and chapter labels.
export function groupSampleWebBook(publication) {
  const items = new Map((publication.items || []).map(item => [item.order, item]));
  const themed = STORY_THEMES.flatMap(theme => (sampleOrdersByTheme[theme.code] || []).flatMap((order, index) => {
    const item = items.get(order);
    if (!item) return [];
    items.delete(order);
    return [{
      ...item, themeCode:theme.code, chapterTitle:theme.label, sourceSequenceOrder:index + 1,
    }];
  }));
  return { ...publication, items:[...themed, ...items.values()] };
}
