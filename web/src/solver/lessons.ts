import type { Group, Lesson, PlanInput, Section } from '../types'
import { t } from '../language'

/** A lesson that still has to be given a place. */
export type OpenLesson = Pick<Lesson, 'id' | 'sectionId' | 'groupIds' | 'studentCount' | 'duration'>

export type Problem = { groups: Group[]; lessons: OpenLesson[] }

/**
 * Turns either kind of institution's input into lessons. Schools name the groups of each section; universities give
 * enrollments, of which students with exactly the same sections are merged into one group.
 */
export function lessonsOf(input: PlanInput): Problem {
  const { groups, groupIds } = input.enrollments.length
    ? groupsFromEnrollments(input)
    : { groups: input.groups, groupIds: (s: Section) => s.groupIds }
  const sizes = new Map(groups.map(g => [g.id, g.size]))
  const lessons = input.sections.flatMap(section => {
    const attending = groupIds(section)
    const studentCount = attending.reduce((sum, id) => sum + sizes.get(id)!, 0)
    return section.meetings.map((duration, i) => ({
      id: `${section.id}#${i + 1}`,
      sectionId: section.id,
      groupIds: attending,
      studentCount,
      duration,
    }))
  })
  return { groups, lessons }
}

function groupsFromEnrollments(input: PlanInput) {
  const sectionsByStudent = new Map<string, Set<string>>()
  for (const { studentId, sectionId } of input.enrollments) {
    if (!sectionsByStudent.has(studentId)) sectionsByStudent.set(studentId, new Set())
    sectionsByStudent.get(studentId)!.add(sectionId)
  }
  const students = new Map<string, { sections: Set<string>; size: number }>()
  for (const sections of sectionsByStudent.values()) {
    const combination = JSON.stringify([...sections].sort())
    const known = students.get(combination)
    if (known) known.size++
    else students.set(combination, { sections, size: 1 })
  }
  const groups: Group[] = []
  const bySection = new Map<string, string[]>()
  for (const { sections, size } of students.values()) {
    const number = groups.length + 1
    groups.push({ id: `G${number}`, name: t(`Grup ${number}`, `Group ${number}`), size })
    for (const id of sections) bySection.set(id, [...(bySection.get(id) ?? []), `G${number}`])
  }
  return { groups, groupIds: (s: Section) => bySection.get(s.id) ?? [] }
}
