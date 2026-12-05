// M-PEOPLE-1: only a birth date that exists in the calendar links two namesakes.
package io.github.internationalpatientsummary.app.ips

import org.junit.Assert.assertEquals
import org.junit.Test

class PeopleDateTest {
    private fun summary(id: Long, born: String) = Summary(
        id = id,
        bytes = ByteArray(0),
        patient = PatientInfo("Test Namesake", born, null, emptyList()),
        document = DocumentInfo(null, null, emptyList()),
        sections = emptyList(),
        allergyAlert = AllergyAlert(false, emptyList()),
    )

    private fun people(born: String) = People.group(listOf(summary(1, born), summary(2, born))).size

    @Test fun anImpossibleOrPartialDateLinksNobody() {
        listOf("2025-02-30", "2025-13-01", "2025-00-10", "2025-02", "+2025-02-01").forEach {
            assertEquals(it, 2, people(it))
        }
    }

    @Test fun aRealDateLinksNamesakes() = assertEquals(1, people("2024-02-29"))
}
