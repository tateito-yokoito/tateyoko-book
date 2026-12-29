import { curriculumQuestion, curriculumStoryTitle, currentBookThemeLabel, sortCurriculumStories } from './bookCurriculum.js';
import { createBookEdition, selectedBookText } from "./bookEdition.js";
import { bookPhotoDimensions, compareBookPhotoOrder, PHOTO_FIRST_PAPER_LAYOUT, photoBookLayout } from "./bookPhotoLayout.js";
import { resolveBookTheme } from "./bookTheme.js";

// The same normalized edition feeds the editing preview and every PDF export.
export function editionFromBookWork({
  title, subtitle, subjectName, footerText, answers = [], questionForAnswer,
  mediaByAnswerId = {}, contributions = [], webBookUrl = null, mode = "draft", includeWebBookQr = true, paper = null
}) {
  return createBookEdition({
    title, subtitle, subjectName, footerText, webBookUrl, mode, includeWebBookQr, contributions, paperLayout: paper?.version, photoBalance: paper?.photoBalance, typography: paper?.typography,
    stories: sortCurriculumStories(answers.map(answer => {
      const media = mediaByAnswerId[answer.id] || [];
      const photos = media.filter(item => item.asset_type === "photo" && item.url);
      if (paper?.version === PHOTO_FIRST_PAPER_LAYOUT) photos.sort(compareBookPhotoOrder);
      const question = questionForAnswer(answer) || {};
      const theme = resolveBookTheme(question, answer);
      const heading = paper?.storyHeadings?.[answer.id];
      const edit = answer.meta_json?.book_story_edit ?? paper?.storyEdits?.[answer.id];
      const body = (typeof edit?.body === "string" && edit.body.trim()) || selectedBookText(answer);
      const questionText = [question.content, question.text, question.custom_question_text,
        question.question_text_snapshot, answer.question_text, answer.question_text_snapshot]
        .find(text => text?.trim());
      const storyTitle = curriculumQuestion(question) || !questionText
        ? curriculumStoryTitle(answer, body) : questionText;
      return {
        id: answer.id,
        sourceUserQuestionId: answer.user_question_id || question.user_question_id || "",
        question: (typeof edit?.question === "string" && edit.question.trim()) || (heading?.question ?? storyTitle),
        themeCode: heading?.themeCode ?? theme.themeCode,
        themeLabel: mode === "draft"
          ? currentBookThemeLabel(heading?.themeCode ?? theme.themeCode, heading?.themeLabel ?? theme.themeLabel)
          : heading?.themeLabel ?? theme.themeLabel,
        themeOrder: heading ? heading.themeOrder : theme.themeOrder,
        body,
        hasAudio: edit?.includeAudio !== false && media.some(item => item.asset_type === "audio" && (item.storage_path || item.url)),
        photoLayout: paper?.choices?.[answer.id] || null,
        photos: photos.map((item, index) => ({
          id: item.id,
          url: item.url,
          caption: (paper?.version === PHOTO_FIRST_PAPER_LAYOUT ? item.meta_json?.caption || item.caption : item.caption || item.meta_json?.caption) || "",
          ...(paper?.photoSizes?.[item.id] || bookPhotoDimensions(item.meta_json?.width, item.meta_json?.height)),
          bookLayout: photoBookLayout(item, index)
        })).filter(item => item.bookLayout.placement !== "excluded")
      };
    }).filter(story => story.body || story.photos.some(photo => photo.bookLayout.placement !== "excluded")))
  });
}
