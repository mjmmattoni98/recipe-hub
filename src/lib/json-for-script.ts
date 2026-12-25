// JSON for an inline <script>. Without the escape, a "</script>" inside the
// data would close the tag, and the rest would be treated as HTML.
export const jsonForScript = (data: unknown) =>
  JSON.stringify(data).replace(/</g, "\\u003c");
