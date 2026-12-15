package org.tukutuku.jakeos.focus

enum class FocusProfile(val label:String, val defaultMinutes:Int) {
    DEEP_WORK("Deep work",90), WORKDAY("Workday",120), MEETING("Meeting",50),
    WRITING("Writing",90), DEVELOPMENT("Development",90)
}
object FocusPolicy {
    val presets=listOf(25,50,90,120)
    fun validMinutes(minutes:Int)=minutes in 5..240
    fun remainingMillis(endElapsed:Long,endWall:Long,nowElapsed:Long,nowWall:Long):Long =
        minOf(endElapsed-nowElapsed,endWall-nowWall).coerceAtLeast(0)
    fun active(remaining:Long)=remaining>0
    fun focusedMillis(startElapsed:Long,endElapsed:Long,nowElapsed:Long):Long =
        (minOf(endElapsed,nowElapsed)-startElapsed).coerceAtLeast(0)
}
