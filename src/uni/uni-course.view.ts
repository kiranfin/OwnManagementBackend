import { UniAssignedBy, UniEventKind } from "@prisma/client";
import { UniColor } from "./uni-color";
import { CourseFlag } from "./uni-course-flags";
import { WeeklySlot } from "./uni-slots";

/** Answer of `GET /api/uni/courses`. */
export type CourseView = {
  abbreviation: string;
  archived: boolean;
  color: UniColor;
  deadlineCount: number;
  exam: { endAt: Date; id: string; location: string | null; startAt: Date } | null;
  flags: CourseFlag[];
  id: string;
  iliasObjects: Array<{ assignedBy: UniAssignedBy | null; label: string; objectKey: string }>;
  kinds: UniEventKind[];
  noDeadlines: boolean;
  openDeadlineCount: number;
  slots: WeeklySlot[];
  title: string;
};
