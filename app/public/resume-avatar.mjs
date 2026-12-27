// @ts-check
// Exact legacy demo asset only. Never classify user photos by color or shape.
export const legacyDemoPhoto="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAAB4CAIAAACCf2CZAAABfElEQVR4nO3asVEEQQwEwA+aQIiGnPBw8ciA+rpfzQiuqyYATXta7ePz61t+yaM+wfIAAgQIEKDFAQQIECBAiwMIECBAgBYHECBAgG4M9Pb+8UzuCPQkTZ2pAHSBpsiUBnpRJ28UBTqiEzbKAR3USRqFgI7rxIwSQEM6GaNxoFGdgBGgKlBAZ9oIUA8opjNqBAgQIECAAAECBAgQIECA/hWQbR7QHzEanR9QG8hVo2kUmNxldQ2Q23zOKDmw/0H7gC4zVeb0R3E30P4AAgQIEKDFAQQIEKC7Au1fxGzzm4AOvpYlpTzat4FGdQJGbvMloLDOnNF5oArNHNNhoLrOcaOTQHWXCaNjQHWRIaMzQHWLOaMDQHWFUSNAw0D1/tNGLwHVmweMAI0B1TtnjC4C1dvGjAANANV7Jo0AnQaqNwwbAToKVO+WNwIEKAZUb1UxAgQoA1Tv0zICBAhQH6jepGgECBAgQIAArQ0gQIAAAVocQIAAAQK0OIBeBfoBD6ml/WSoEqcAAAAASUVORK5CYII=";
/** @param {unknown} photo */
export const isResumePlaceholder=photo=>!photo||photo===legacyDemoPhoto;
export const resumeAvatarGlyph='<svg viewBox="0 0 48 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="23" r="9"/><path d="M9 53v-5a15 15 0 0 1 30 0v5"/></svg>';
export const resumeAvatarPlaceholder='<span class="resume-photo resume-photo-placeholder" role="img" aria-label="未上传照片">'+resumeAvatarGlyph+'</span>';
