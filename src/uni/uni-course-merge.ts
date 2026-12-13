/** The names a course answers to besides its own: C@MPUS course ids and comparable titles of merged courses. */
export type CourseAliases = { mergedCampusIds: string[]; mergedNormTitles: string[] };

type MergeSide = CourseAliases & { campusId: string | null; normTitle: string };

const unique = (values: string[]) => [...new Set(values)];

/**
 * The aliases a course has after another course was merged into it. The source course disappears, so its own id and
 * title (and everything it had absorbed before) become aliases of the target: the next sync then adds its dates to the
 * target instead of creating the source again.
 */
export function mergeAliases(target: MergeSide, source: MergeSide): CourseAliases {
  const campusIds = [...target.mergedCampusIds, ...source.mergedCampusIds, ...(source.campusId ? [source.campusId] : [])];
  const normTitles = [...target.mergedNormTitles, ...source.mergedNormTitles, source.normTitle];

  return {
    mergedCampusIds: unique(campusIds).filter((id) => id !== target.campusId),
    mergedNormTitles: unique(normTitles).filter((title) => title !== target.normTitle)
  };
}
