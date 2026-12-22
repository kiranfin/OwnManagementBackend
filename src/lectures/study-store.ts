import { Prisma, StudyLecture } from "@prisma/client";
import { normalizeTitle } from "../uni/uni-title";
import { StudyLectureData, StudyOverview } from "./study-overview.parser";

const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);

/** Whether a field of `next` differs from the stored row. */
function differs<T extends object>(stored: T, next: Partial<T>): boolean {
  return (Object.keys(next) as Array<keyof T>).some((key) => comparable(stored[key]) !== comparable(next[key]));
}

/** Adds new lectures, updates changed ones and removes the ones that are gone. Pins stay. */
async function storeLectures(tx: Prisma.TransactionClient, subjectId: string, stored: StudyLecture[], lectures: StudyLectureData[]) {
  const known = new Map(stored.map((lecture) => [lecture.remoteId, lecture]));
  const remoteIds = lectures.map((lecture) => lecture.remoteId);

  await tx.studyLecture.deleteMany({ where: { remoteId: { notIn: remoteIds }, subjectId } });
  await tx.studyLecture.createMany({ data: lectures.filter((lecture) => !known.has(lecture.remoteId)).map((lecture) => ({ ...lecture, subjectId })) });

  for (const lecture of lectures) {
    const row = known.get(lecture.remoteId);
    if (row && differs<StudyLectureData>(row, lecture)) await tx.studyLecture.update({ data: lecture, where: { id: row.id } });
  }
}

/**
 * Brings the stored subjects of a user to the state of Study. Call it inside a transaction. The course, mode and pins
 * the user chose are never touched.
 */
export async function storeOverview(tx: Prisma.TransactionClient, userId: string, overview: StudyOverview): Promise<void> {
  const stored = await tx.studySubject.findMany({ include: { lectures: true }, where: { userId } });
  const remoteIds = overview.subjects.map((subject) => subject.remoteId);

  await tx.studySubject.deleteMany({ where: { remoteId: { notIn: remoteIds }, userId } });

  for (const { examDate, lectures, position, remoteId, title } of overview.subjects) {
    const data = { examDate, normTitle: normalizeTitle(title), position, title };
    const row = stored.find((subject) => subject.remoteId === remoteId);

    if (!row) {
      await tx.studySubject.create({ data: { ...data, lectures: { createMany: { data: lectures } }, remoteId, userId } });
      continue;
    }

    if (differs(row, data)) await tx.studySubject.update({ data, where: { id: row.id } });
    await storeLectures(tx, row.id, row.lectures, lectures);
  }
}
