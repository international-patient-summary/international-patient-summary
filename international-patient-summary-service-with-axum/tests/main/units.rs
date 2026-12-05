//! The small public surfaces: the refusals' words and pointers.

use ips_service::ips::Refusal;

const ALL: [Refusal; 5] = [
    Refusal::NotABundle,
    Refusal::NotADocument,
    Refusal::NoComposition,
    Refusal::NotAPatientSummary,
    Refusal::NoSubject,
];

#[test]
fn every_refusal_has_its_own_code_detail_and_pointer() {
    let mut codes: Vec<_> = ALL.iter().map(|refusal| refusal.code()).collect();
    let mut details: Vec<_> = ALL.iter().map(|refusal| refusal.detail()).collect();
    let mut pointers: Vec<_> = ALL.iter().map(|refusal| refusal.pointer()).collect();
    for list in [&mut codes, &mut details, &mut pointers] {
        list.sort_unstable();
        list.dedup();
        assert_eq!(list.len(), ALL.len(), "no two refusals share a value");
    }
    assert!(pointers.iter().all(|pointer| pointer.starts_with("#/")));
}
