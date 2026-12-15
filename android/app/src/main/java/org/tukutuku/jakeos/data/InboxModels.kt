package org.tukutuku.jakeos.data

data class InboxAccount(val source: String, val account: String? = null, val status: String, val unreadCount: Int? = null, val transport: String? = null)
data class InboxMessage(val id: String, val source: String, val account: String, val sender: String, val subject: String, val receivedAt: String, val unread: Boolean, val priority: Boolean, val needsReview: Boolean = false, val reviewReasons: List<String> = emptyList(), val deadlineCandidate: String? = null)
data class InboxSnapshot(val accounts: List<InboxAccount> = emptyList(), val messages: List<InboxMessage> = emptyList(), val unreadCount: Int? = null, val generatedAt: String)

data class FollowupRequest(val source: String, val account: String, val messageId: String, val subject: String, val days: Int)
data class CalendarConflict(val first: String, val second: String, val startsAt: String, val endsAt: String)
data class FreeSlot(val startsAt: String, val endsAt: String, val minutes: Int)
data class CalendarInsights(val conflictCount: Int = 0, val conflicts: List<CalendarConflict> = emptyList(), val freeSlots: List<FreeSlot> = emptyList(), val freeMinutes: Int = 0)
data class BriefCoverage(val day: Boolean = false, val home: Boolean = false, val inbox: Boolean = false, val followups: Boolean = false)
data class PersonalBrief(val generatedAt: String, val day: DayResponse? = null, val home: HomeResponse? = null, val calendar: CalendarInsights? = null, val inbox: InboxSnapshot? = null, val followups: List<PrivateFollowup>? = null, val coverage: BriefCoverage = BriefCoverage())

data class PrivateFollowup(val id: String, val title: String, @com.squareup.moshi.Json(name="due_at") val dueAt: String, @com.squareup.moshi.Json(name="completed_at") val completedAt: String? = null)
data class FollowupEnvelope(val item: PrivateFollowup)
