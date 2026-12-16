const labels = {
  FULL_TIME: ["Full-time", "Tam zamanlı"],
  PART_TIME: ["Part-time", "Yarı zamanlı"],
  CONTRACT: ["Contract", "Sözleşmeli"],
  INTERNSHIP: ["Internship", "Staj"],
  TEMPORARY: ["Temporary", "Geçici"],
  ON_SITE: ["On-site", "Ofiste"],
  HYBRID: ["Hybrid", "Hibrit"],
  REMOTE: ["Remote", "Uzaktan"],
} as const;
export function jobTypeLabel(locale: "en" | "tr", type: keyof typeof labels) {
  return labels[type][locale === "tr" ? 1 : 0];
}
