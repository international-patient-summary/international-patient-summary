// Model values in the interface's words (spec M-I18N-1). Clinical text passes
// through untouched; only the app's own words come from string resources.
package io.github.internationalpatientsummary.app.ui

import android.content.res.Resources
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import io.github.internationalpatientsummary.app.Problem
import io.github.internationalpatientsummary.app.R
import io.github.internationalpatientsummary.app.Relationship
import io.github.internationalpatientsummary.app.ips.AppWords
import io.github.internationalpatientsummary.app.ips.DetailKind
import io.github.internationalpatientsummary.app.ips.Refusal
import io.github.internationalpatientsummary.app.ips.Section
import io.github.internationalpatientsummary.app.ips.SectionKey
import io.github.internationalpatientsummary.app.ips.SectionState
import io.github.internationalpatientsummary.app.ips.periodWords
import java.util.Locale

fun refusalText(refusal: Refusal): Int = when (refusal) {
    Refusal.TOO_LARGE -> R.string.refusal_too_large
    Refusal.NOT_JSON -> R.string.refusal_not_json
    Refusal.NOT_A_BUNDLE -> R.string.refusal_not_a_bundle
    Refusal.NOT_A_DOCUMENT -> R.string.refusal_not_a_document
    Refusal.NO_COMPOSITION -> R.string.refusal_no_composition
    Refusal.NOT_A_PATIENT_SUMMARY -> R.string.refusal_not_a_patient_summary
    Refusal.NO_SUBJECT -> R.string.refusal_no_subject
}

fun relationshipText(relationship: Relationship): Int = when (relationship) {
    Relationship.NONE -> R.string.relationship_none
    Relationship.SELF -> R.string.relationship_self
    Relationship.PARTNER -> R.string.relationship_partner
    Relationship.PARENT -> R.string.relationship_parent
    Relationship.CHILD -> R.string.relationship_child
    Relationship.SIBLING -> R.string.relationship_sibling
    Relationship.GRANDPARENT -> R.string.relationship_grandparent
    Relationship.GRANDCHILD -> R.string.relationship_grandchild
    Relationship.FAMILY -> R.string.relationship_family
    Relationship.CARED_FOR -> R.string.relationship_cared_for
}

fun problemText(problem: Problem): Int = when (problem) {
    is Problem.Refused -> refusalText(problem.refusal)
    Problem.Unreadable -> R.string.problem_unreadable
    Problem.EmptyClipboard -> R.string.problem_empty_clipboard
    Problem.ShareFailed -> R.string.share_failed
}

fun sectionTitle(key: SectionKey): Int = when (key) {
    SectionKey.ALLERGIES -> R.string.section_allergies
    SectionKey.MEDICATIONS -> R.string.section_medications
    SectionKey.PROBLEMS -> R.string.section_problems
    SectionKey.IMMUNIZATIONS -> R.string.section_immunizations
    SectionKey.RESULTS -> R.string.section_results
    SectionKey.PROCEDURES -> R.string.section_procedures
    SectionKey.DEVICES -> R.string.section_devices
    SectionKey.VITAL_SIGNS -> R.string.section_vital_signs
    SectionKey.PAST_ILLNESS -> R.string.section_past_illness
    SectionKey.FUNCTIONAL -> R.string.section_functional
    SectionKey.PLAN_OF_CARE -> R.string.section_plan_of_care
    SectionKey.SOCIAL_HISTORY -> R.string.section_social_history
    SectionKey.PREGNANCY -> R.string.section_pregnancy
    SectionKey.ADVANCE_DIRECTIVES -> R.string.section_advance_directives
    SectionKey.ALERTS -> R.string.section_alerts
    SectionKey.PATIENT_STORY -> R.string.section_patient_story
}

@Composable
fun sectionTitleText(section: Section): String = when (val key = section.key) {
    null -> section.documentTitle ?: stringResource(R.string.section_untitled)
    else -> stringResource(sectionTitle(key))
}

/** The section's state in words; one with only a narrative says so, rather than "Not recorded" (M-VIEW-6). */
fun stateText(section: Section): Int? =
    if (section.state == SectionState.NOT_RECORDED && section.entries.isEmpty() && section.narrative != null) {
        R.string.state_narrative_only
    } else {
        stateText(section.state)
    }

fun stateText(state: SectionState): Int? = when (state) {
    SectionState.KNOWN -> null
    SectionState.NONE_KNOWN -> R.string.state_none_known
    SectionState.NOT_RECORDED -> R.string.state_not_recorded
    SectionState.UNAVAILABLE -> R.string.state_unavailable
    SectionState.MISSING -> R.string.state_missing
}

fun detailLabel(kind: DetailKind): Int = when (kind) {
    DetailKind.NOT_TO_BE_GIVEN -> R.string.detail_not_to_be_given
    DetailKind.NOT_TO_BE_DONE -> R.string.detail_not_to_be_done
    DetailKind.TYPE -> R.string.detail_type
    DetailKind.DOSAGE_INCOMPLETE -> R.string.detail_dosage_incomplete
    DetailKind.DOSE -> R.string.detail_dose
    DetailKind.LOT -> R.string.detail_lot
    DetailKind.STATUS -> R.string.detail_status
    DetailKind.CRITICALITY -> R.string.detail_criticality
    DetailKind.REACTIONS -> R.string.detail_reactions
    DetailKind.DOSAGE -> R.string.detail_dosage
    DetailKind.DATE -> R.string.detail_date
    DetailKind.ONSET -> R.string.detail_onset
    DetailKind.ABATEMENT -> R.string.detail_abatement
    DetailKind.VALUE -> R.string.detail_value
    DetailKind.INTERPRETATION -> R.string.detail_interpretation
    DetailKind.REFERENCE_RANGE -> R.string.detail_reference_range
    DetailKind.PERMIT -> R.string.detail_permit
    DetailKind.DENY -> R.string.detail_deny
    DetailKind.CONSENT -> R.string.detail_consent
    DetailKind.REACTION_SUBSTANCE -> R.string.detail_reaction_substance
    DetailKind.ACTIVITIES -> R.string.detail_activities
}

/** FHIR codes the app puts in words (M-VIEW-7), the same set as the iOS app's `code.*`. */
val CODE_WORDS: Map<String, Int> = mapOf(
    "active" to R.string.code_active,
    "allergy" to R.string.code_allergy,
    "amended" to R.string.code_amended,
    "cancelled" to R.string.code_cancelled,
    "completed" to R.string.code_completed,
    "confirmed" to R.string.code_confirmed,
    "corrected" to R.string.code_corrected,
    "differential" to R.string.code_differential,
    "draft" to R.string.code_draft,
    "entered-in-error" to R.string.code_entered_in_error,
    "final" to R.string.code_final,
    "high" to R.string.code_high,
    "in-progress" to R.string.code_in_progress,
    "inactive" to R.string.code_inactive,
    "intended" to R.string.code_intended,
    "intolerance" to R.string.code_intolerance,
    "low" to R.string.code_low,
    "not-done" to R.string.code_not_done,
    "not-started" to R.string.code_not_started,
    "not-taken" to R.string.code_not_taken,
    "on-hold" to R.string.code_on_hold,
    "preliminary" to R.string.code_preliminary,
    "preparation" to R.string.code_preparation,
    "presumed" to R.string.code_presumed,
    "provisional" to R.string.code_provisional,
    "recurrence" to R.string.code_recurrence,
    "refuted" to R.string.code_refuted,
    "registered" to R.string.code_registered,
    "relapse" to R.string.code_relapse,
    "remission" to R.string.code_remission,
    "resolved" to R.string.code_resolved,
    "scheduled" to R.string.code_scheduled,
    "stopped" to R.string.code_stopped,
    "unable-to-assess" to R.string.code_unable_to_assess,
    "unconfirmed" to R.string.code_unconfirmed,
    "unknown" to R.string.code_unknown,
)

/** A FHIR code in the interface's words ("active" -> "Active"); an unknown code as written. */
@Composable
fun codeText(code: String): String = CODE_WORDS[code]?.let { stringResource(it) } ?: code

private val SEVERITY_WORDS: Map<String, Int> = mapOf(
    "mild" to R.string.severity_mild,
    "moderate" to R.string.severity_moderate,
    "severe" to R.string.severity_severe,
)

/** The web viewer's interpretation words, the same set as [AppWords.INTERPRETATIONS]. */
val INTERPRETATION_WORDS: Map<String, Int> = mapOf(
    "N" to R.string.interpretation_n,
    "A" to R.string.interpretation_a,
    "AA" to R.string.interpretation_aa,
    "H" to R.string.interpretation_h,
    "HH" to R.string.interpretation_hh,
    "HU" to R.string.interpretation_hu,
    "L" to R.string.interpretation_l,
    "LL" to R.string.interpretation_ll,
    "LU" to R.string.interpretation_lu,
    "POS" to R.string.interpretation_pos,
    "NEG" to R.string.interpretation_neg,
    "IND" to R.string.interpretation_ind,
    "DET" to R.string.interpretation_det,
    "ND" to R.string.interpretation_nd,
    "U" to R.string.interpretation_u,
    "D" to R.string.interpretation_d,
    "B" to R.string.interpretation_b,
    "W" to R.string.interpretation_w,
    "S" to R.string.interpretation_s,
    "R" to R.string.interpretation_r,
    "I" to R.string.interpretation_i,
)

/** [value] with the app's own words in the reader's language (M-I18N-1). */
fun appWords(resources: Resources, locale: Locale, value: String): String = AppWords.render(value) { key, arguments ->
    val first = arguments.firstOrNull().orEmpty()
    fun word(id: Int?) = id?.let(resources::getString) ?: first
    when (key) {
        "frequency" -> resources.getString(
            if (first == "1") R.string.dosage_frequency_once else R.string.dosage_frequency,
            first,
            periodWords(arguments[1], arguments[2], locale),
        )
        "asNeeded" -> resources.getString(R.string.dosage_as_needed)
        "severity" -> word(SEVERITY_WORDS[first])
        "interpretation" -> word(INTERPRETATION_WORDS[first])
        "status" -> word(CODE_WORDS[first])
        "noValue" -> resources.getString(R.string.result_no_value)
        "doNotGive" -> resources.getString(R.string.detail_not_to_be_given)
        "doNotDo" -> resources.getString(R.string.detail_not_to_be_done)
        "notStated" -> resources.getString(R.string.entry_not_stated)
        "partNotRead" -> resources.getString(R.string.entry_part_not_read)
        else -> resources.getString(R.string.activity_not_shown, first)
    }
}

/** The words for a FHIR gender code, or null for a code the app does not know. */
fun genderWord(code: String): Int? = when (code) {
    "male" -> R.string.gender_male
    "female" -> R.string.gender_female
    "other" -> R.string.gender_other
    "unknown" -> R.string.gender_unknown
    else -> null
}

@Composable
fun genderText(code: String): String = genderWord(code)?.let { stringResource(it) } ?: code
