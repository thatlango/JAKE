package org.tukutuku.jakeos.data

data class InboxAccount(val source: String, val account: String? = null, val status: String, val unreadCount: Int? = null)
data class InboxMessage(val id: String, val source: String, val account: String, val sender: String, val subject: String, val receivedAt: String, val unread: Boolean, val priority: Boolean)
data class InboxSnapshot(val accounts: List<InboxAccount> = emptyList(), val messages: List<InboxMessage> = emptyList(), val unreadCount: Int? = null, val generatedAt: String)
