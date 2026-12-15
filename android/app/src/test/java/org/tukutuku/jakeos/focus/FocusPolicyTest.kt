package org.tukutuku.jakeos.focus
import org.junit.Test
import org.junit.Assert.*
class FocusPolicyTest {
    @Test fun durationBounds(){assertFalse(FocusPolicy.validMinutes(4));assertTrue(FocusPolicy.validMinutes(5));assertTrue(FocusPolicy.validMinutes(240));assertFalse(FocusPolicy.validMinutes(241))}
    @Test fun elapsedOrWallDeadlineWins(){assertEquals(500L,FocusPolicy.remainingMillis(2000,3000,1500,2000));assertEquals(0L,FocusPolicy.remainingMillis(2000,3000,1500,3100));assertEquals(0L,FocusPolicy.remainingMillis(2000,3000,2100,1000))}
    @Test fun historyCannotExceedSession(){assertEquals(1000L,FocusPolicy.focusedMillis(1000,2000,3000));assertEquals(0L,FocusPolicy.focusedMillis(1000,2000,100));assertEquals(500L,FocusPolicy.focusedMillis(1000,2000,1500))}
}
