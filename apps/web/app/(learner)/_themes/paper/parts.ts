'use client';

import * as menu from '../_shared/AccountMenu';
import * as progress from '../_shared/Analytics';
import * as progressLoading from '../_shared/AnalyticsLoading';
import * as calendar from '../_shared/CalendarLink';
import * as coach from '../_shared/CoachTalk';
import * as connectors from '../_shared/Connectors';
import * as empty from '../_shared/EmptyCard';
import * as lesson from '../_shared/LessonShape';
import { withLook } from '../_shared/look';
import * as more from '../_shared/MoreCourses';
import * as lms from '../_shared/MyLms';
import * as name from '../_shared/NameForm';
import * as notice from '../_shared/Notice';
import * as noticeLoading from '../_shared/NoticeLoading';
import * as pieces from '../_shared/pieces';
import { LOOK } from './look';

/** The parts that every theme shares, in this theme's look. */
export const AccountMenu = withLook(LOOK, menu.AccountMenu);
export const Analytics = withLook(LOOK, progress.Analytics);
export const AnalyticsLoading = withLook(LOOK, progressLoading.AnalyticsLoading);
export const AskCoach = withLook(LOOK, coach.AskCoach);
export const CalendarLink = withLook(LOOK, calendar.CalendarLink);
export const CoachTalk = withLook(LOOK, coach.CoachTalk);
export const TalkButton = withLook(LOOK, coach.TalkButton);
export const Connectors = withLook(LOOK, connectors.Connectors);
export const EmptyCard = withLook(LOOK, empty.EmptyCard);
export const MoreCourses = withLook(LOOK, more.MoreCourses);
export const MyLms = withLook(LOOK, lms.MyLms);
export const NameForm = withLook(LOOK, name.NameForm);
export const Notice = withLook(LOOK, notice.Notice);
export const NoticeLoading = withLook(LOOK, noticeLoading.NoticeLoading);
export const ItemRow = withLook(LOOK, pieces.ItemRow);
export const LessonShape = withLook(LOOK, lesson.LessonShape);
export const Line = withLook(LOOK, pieces.Line);
export const LoadingPage = withLook(LOOK, pieces.LoadingPage);
export const Shape = withLook(LOOK, pieces.Shape);
