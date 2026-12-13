import { mergeAliases } from "./uni-course-merge";

const side = (campusId: string | null, normTitle: string, mergedCampusIds: string[] = [], mergedNormTitles: string[] = []) => ({
  campusId,
  mergedCampusIds,
  mergedNormTitles,
  normTitle
});

describe("mergeAliases", () => {
  it("turns the id and the title of the source into aliases of the target", () => {
    expect(mergeAliases(side("10", "ase vorlesung"), side("11", "ase übung"))).toEqual({ mergedCampusIds: ["11"], mergedNormTitles: ["ase übung"] });
  });

  it("keeps what both courses had absorbed before and lists nothing twice", () => {
    const result = mergeAliases(side("10", "a", ["12"], ["x"]), side("11", "b", ["12", "13"], ["x", "y"]));

    expect(result).toEqual({ mergedCampusIds: ["12", "13", "11"], mergedNormTitles: ["x", "y", "b"] });
  });

  it("does not list the own id or title of the target, and skips a source without a C@MPUS id", () => {
    expect(mergeAliases(side("10", "same"), side(null, "same", ["10"]))).toEqual({ mergedCampusIds: [], mergedNormTitles: [] });
  });
});
