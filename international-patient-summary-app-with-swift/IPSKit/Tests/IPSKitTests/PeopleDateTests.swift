import Foundation
import Testing

@testable import IPSKit

/// M-PEOPLE-1: only a birth date that exists in the calendar links two namesakes.
@Suite struct PeopleDateTests {
    static func namesake(born: String) throws -> Document {
        let bundle = """
            {"resourceType":"Bundle","type":"document","entry":[
             {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
              "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"}}},
             {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient",
              "name":[{"family":"Namesake"}],"birthDate":"\(born)"}}]}
            """
        return try Document.open(Data(bundle.utf8)).get()
    }

    @Test(arguments: [("2025-02-30", 2), ("2025-13-01", 2), ("2025-02", 2), ("2024-02-29", 1)])
    func onlyARealDayLinks(born: String, count: Int) throws {
        let documents = [try Self.namesake(born: born), try Self.namesake(born: born)]
        #expect(people(documents).count == count)
    }
}
