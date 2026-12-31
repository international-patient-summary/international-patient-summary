// One summary (spec M-VIEW-1 to M-VIEW-7): the allergy alert above
// everything, the patient banner, the document, then the sections in order.
// Nothing here decides what a value is; it lays out what SummaryReader read.
package io.github.internationalpatientsummary.app.ui

import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import io.github.lilydesignsystem.compose.AlertKind
import io.github.lilydesignsystem.compose.InternationalPatientSummaryLazy
import io.github.lilydesignsystem.compose.InternationalPatientSummarySection
import io.github.lilydesignsystem.core.IpsSectionEntry
import io.github.lilydesignsystem.core.ipsContents
import io.github.lilydesignsystem.compose.LilyAlert
import io.github.lilydesignsystem.compose.RecordList
import io.github.lilydesignsystem.compose.RecordListItem
import io.github.lilydesignsystem.core.IpsSectionStatus
import io.github.lilydesignsystem.core.RecordListStatus
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.internationalpatientsummary.app.R
import io.github.internationalpatientsummary.app.Relationship
import io.github.internationalpatientsummary.app.ShareFormat
import io.github.internationalpatientsummary.app.ips.AllergyAlert
import io.github.internationalpatientsummary.app.ips.Detail
import io.github.internationalpatientsummary.app.ips.DetailKind
import io.github.internationalpatientsummary.app.ips.DocumentInfo
import io.github.internationalpatientsummary.app.ips.Entry
import io.github.internationalpatientsummary.app.ips.Format
import io.github.internationalpatientsummary.app.ips.PatientInfo
import io.github.internationalpatientsummary.app.ips.Section
import io.github.internationalpatientsummary.app.ips.SectionState
import io.github.internationalpatientsummary.app.ips.Summary
import java.time.LocalDate

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SummaryScreen(
    summary: Summary,
    relationship: Relationship,
    onBack: (() -> Unit)?,
    /** M-SHARE-1: the file (FHIR JSON) or the one-page PDF (M-PDF-1). */
    onShare: (ShareFormat) -> Unit,
    onDelete: () -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        summary.listTitle ?: stringResource(R.string.list_untitled),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.semantics { heading() },
                    )
                },
                navigationIcon = {
                    // Beside the list (M-TAB-1) there is nothing to go back to.
                    if (onBack != null) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.action_back))
                        }
                    }
                },
                actions = {
                    ShareMenu(onShare)
                    IconButton(onClick = onDelete) {
                        Icon(Icons.Filled.Delete, contentDescription = stringResource(R.string.action_delete_summary))
                    }
                },
            )
        },
    ) { padding ->
        // Lily's lazy summary: the banner and the alert first, then one item per section (spec §9.1). The document's own
        // sections already include a missing required one, in words, so Lily adds none of its own.
        // A section outside the registry gets a key of its own, so each contents entry finds its section.
        val usedKeys = mutableSetOf<String>()
        val entries = summary.sections.mapIndexed { index, section ->
            val baseKey = section.key?.lilyKey ?: "other-$index"
            val uniqueKey = if (usedKeys.add(baseKey)) baseKey else "$baseKey-$index"
            IpsSectionEntry(uniqueKey, sectionTitleText(section), lilyStatus(section.state))
        }
        val headings = mapOf(
            "medications" to stringResource(R.string.section_medications),
            "allergies" to stringResource(R.string.section_allergies),
            "problems" to stringResource(R.string.section_problems),
        )
        val list = rememberLazyListState()
        val scope = rememberCoroutineScope()
        InternationalPatientSummaryLazy(
            label = summary.listTitle ?: stringResource(R.string.list_untitled),
            sections = entries,
            requiredHeadings = headings,
            omittedLabel = stringResource(R.string.state_missing),
            modifier = Modifier.padding(padding).fillMaxSize(),
            state = list,
            contentPadding = PaddingValues(16.dp),
            // M-VIEW-8: the contents, each entry moving to its section.
            contentsLabel = stringResource(R.string.summary_contents),
            onSelectSection = { key ->
                contentsItemIndex(entries, headings, key)?.let { scope.launch { list.animateScrollToItem(it) } }
            },
            banner = {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    if (!summary.allergyAlert.isEmpty) AlertBox(summary.allergyAlert)
                    Banner(summary.patient, relationship)
                    DocumentCard(summary.document)
                }
            },
        ) {
            itemsIndexed(summary.sections, key = { index, _ -> "section-$index" }) { _, section ->
                SectionCard(section)
            }
        }
    }
}

/**
 * The list item of the section [key] names: after the banner and the contents come the document's sections, then
 * any required one Lily adds, in the contents' own order.
 */
internal fun contentsItemIndex(entries: List<IpsSectionEntry>, headings: Map<String, String>, key: String): Int? =
    ipsContents(entries, headings).indexOfFirst { it.key == key }.takeIf { it >= 0 }?.plus(2)

/** Share offers two things (M-SHARE-1): the file as it was opened, or a PDF for people. */
@Composable
private fun ShareMenu(onShare: (ShareFormat) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(Icons.Filled.Share, contentDescription = stringResource(R.string.action_share))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            TrackPopupFocus()
            DropdownMenuItem(
                text = { Text(stringResource(R.string.share_file)) },
                onClick = {
                    open = false
                    onShare(ShareFormat.FILE)
                },
            )
            DropdownMenuItem(
                text = { Text(stringResource(R.string.share_pdf)) },
                onClick = {
                    open = false
                    onShare(ShareFormat.PDF)
                },
            )
        }
    }
}

/** M-VIEW-1: words, an icon, and colour only as reinforcement. */
@Composable
private fun AlertBox(alert: AllergyAlert) {
    Card(
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.errorContainer,
            contentColor = MaterialTheme.colorScheme.onErrorContainer,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Icon(Icons.Filled.Warning, contentDescription = null)
            // Lily's alert: one TalkBack stop, announced when it appears (spec §8, "Lily Design System").
            LilyAlert(
                heading = stringResource(R.string.alert_heading),
                message = buildList {
                    if (alert.sectionMissing) add(stringResource(R.string.alert_allergies_missing))
                    alert.highCriticality.forEach { entry ->
                        val line = stringResource(R.string.alert_high_criticality, entry.alertName)
                        add(if (entry.patientAsserted) line + " · " + stringResource(R.string.entry_patient_stated) else line)
                    }
                    alert.unresolved.forEach { key ->
                        val missing = stringResource(R.string.entry_not_found)
                        add(stringResource(R.string.detail_line, stringResource(sectionTitle(key)), missing))
                    }
                    alert.others.forEach { entry ->
                        val name = entry.text ?: stringResource(R.string.entry_no_concept, entry.resourceType)
                        add(stringResource(R.string.alert_other_type, name))
                    }
                }.joinToString("\n"),
                kind = AlertKind.Error,
            )
        }
    }
}

@Composable
private fun Banner(patient: PatientInfo?, relationship: Relationship) {
    val locale = currentLocale()
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                stringResource(R.string.patient_heading),
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier.semantics { heading() },
            )
            // M-PEOPLE-3: the app's note about this person, not part of the document.
            val relationshipLine: @Composable () -> Unit = {
                if (relationship != Relationship.NONE) {
                    Text(stringResource(R.string.patient_relationship, stringResource(relationshipText(relationship))))
                }
            }
            if (patient == null) {
                Text(stringResource(R.string.patient_not_in_document), style = MaterialTheme.typography.titleLarge)
                relationshipLine()
                return@Column
            }
            Text(
                patient.name ?: stringResource(R.string.patient_unnamed),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
            )
            relationshipLine()
            if (patient.deceased) {
                val died = Format.date(patient.deceasedDate, locale)
                Text(
                    died?.let { stringResource(R.string.patient_deceased_on, it) } ?: stringResource(R.string.patient_deceased),
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Format.date(patient.birthDate, locale)?.let { born ->
                val age = if (patient.deceased) null else Format.ageText(patient.birthDate, LocalDate.now(), locale)
                Text(
                    if (age == null) {
                        stringResource(R.string.patient_born, born)
                    } else {
                        stringResource(R.string.patient_born_with_age, born, age)
                    },
                )
            }
            patient.gender?.let { Text(stringResource(R.string.patient_gender, genderText(it))) }
            patient.identifiers.forEach { identifier ->
                val system = identifier.type ?: identifier.system.ifEmpty { stringResource(R.string.identifier_no_system) }
                Text(stringResource(R.string.identifier_line, system, identifier.value), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun DocumentCard(document: DocumentInfo) {
    val locale = currentLocale()
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                stringResource(R.string.document_heading),
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier.semantics { heading() },
            )
            Text(document.title ?: stringResource(R.string.document_untitled), style = MaterialTheme.typography.titleMedium)
            // M-VIEW-2: a draft, amended or withdrawn document must not read like a final one.
            document.statusToShow?.let { status ->
                Text(
                    stringResource(R.string.detail_line, stringResource(R.string.document_status), codeText(status)),
                    color = if (status == "entered-in-error") MaterialTheme.colorScheme.error else Color.Unspecified,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Format.date(document.date, locale)?.let { Text(stringResource(R.string.document_date, it)) }
            if (document.authors.isNotEmpty()) {
                Text(stringResource(R.string.document_authors, document.authors.joinToString(", ")))
            }
        }
    }
}

@Composable
private fun SectionCard(section: Section) {
    // Allergies are never collapsed (M-VIEW-3); no section is. Only the narrative
    // beside entries is behind a toggle, since the entries already say it.
    var showNarrative by rememberSaveable { mutableStateOf(false) }
    val hasRows = section.entries.isNotEmpty()
    val heading = sectionTitleText(section)
    val state = stateText(section)?.let { stringResource(it) }
    Card(Modifier.fillMaxWidth()) {
        // Lily's section: the heading, the state in words, then the entries (spec §9.1).
        InternationalPatientSummarySection(
            section = section.key?.lilyKey ?: "other",
            heading = heading,
            modifier = Modifier.padding(vertical = 16.dp),
            status = lilyStatus(section.state),
            statusLabel = state,
        ) {
            // M-VIEW-3: the document's own title, as written, when it differs from the app's name.
            section.documentTitle?.takeIf { section.key != null && it != heading }?.let {
                Text(
                    it,
                    Modifier.padding(horizontal = 16.dp),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            // The entries are records: one list, named for the section, each entry one TalkBack stop.
            if (hasRows) {
                RecordList(status = RecordListStatus.Known, statusLabel = heading, label = heading) {
                    section.entries.forEachIndexed { index, entry ->
                        if (index > 0) HorizontalDivider(Modifier.padding(horizontal = 16.dp))
                        RecordListItem { EntryRow(entry) }
                    }
                }
            }
            section.narrative?.let { narrative ->
                if (!hasRows) {
                    Text(narrative, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), style = MaterialTheme.typography.bodyMedium)
                } else {
                    TextButton(
                        onClick = { showNarrative = !showNarrative },
                        modifier = Modifier.padding(horizontal = 4.dp).heightIn(min = 48.dp),
                    ) {
                        Text(stringResource(if (showNarrative) R.string.narrative_hide else R.string.narrative_show))
                    }
                    if (showNarrative) {
                        Text(narrative, Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}

private fun lilyStatus(state: SectionState): IpsSectionStatus = when (state) {
    SectionState.KNOWN -> IpsSectionStatus.Known
    SectionState.NONE_KNOWN -> IpsSectionStatus.NoneKnown
    SectionState.NOT_RECORDED -> IpsSectionStatus.NotRecorded
    SectionState.UNAVAILABLE -> IpsSectionStatus.Unavailable
    SectionState.MISSING -> IpsSectionStatus.Omitted
}

/** One entry, read by a screen reader as one sentence (M-A11Y-1). */
@Composable
private fun EntryRow(entry: Entry) {
    val locale = currentLocale()
    Column(
        Modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) {}
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        when (entry) {
            Entry.NotFound -> Text(
                stringResource(R.string.entry_not_found),
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium,
            )
            is Entry.Resolved -> {
                Text(
                    entry.text ?: stringResource(R.string.entry_no_concept, entry.resourceType),
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Medium,
                )
                if (entry.patientAsserted) Text(stringResource(R.string.entry_patient_stated))
                if (entry.unresolvedResults > 0) {
                    Text(stringResource(R.string.entry_not_found), fontWeight = FontWeight.Medium)
                }
                entry.details.forEach { detail ->
                    val label = stringResource(detailLabel(detail.kind))
                    val value = appWords(LocalResources.current, locale, detailValue(detail, locale))
                    Text(
                        if (detail.value.isEmpty()) label else stringResource(R.string.detail_line, label, value),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun detailValue(detail: Detail, locale: java.util.Locale): String = when (detail.kind) {
    DetailKind.STATUS, DetailKind.CRITICALITY, DetailKind.TYPE ->
        detail.codes.map { codeText(it) }.reduce { first, second -> stringResource(R.string.list_pair, first, second) }
    DetailKind.VALUE ->
        if (detail.resultValues.isEmpty()) {
            detail.displayValue(locale)
        } else {
            val stated = stringResource(R.string.entry_patient_stated)
            val noValue = stringResource(R.string.result_no_value)
            val line = stringResource(R.string.detail_line)
            val rangeLabel = stringResource(R.string.detail_reference_range)
            val statuses = detail.resultValues.mapNotNull { it.status }.associateWith { codeText(it) }
            detail.resultValues.joinToString("; ") { part ->
                val words = part.written(
                    range = { line.format(locale, rangeLabel, it) },
                    statusWords = { statuses.getValue(it) },
                    noValue = noValue,
                )
                if (part.patientAsserted) "$words ($stated)" else words
            }
        }
    else -> detail.displayValue(locale)
}
