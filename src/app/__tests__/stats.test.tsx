import { InMemoryCache } from '@apollo/client'
import { MockedProvider } from '@apollo/client/testing/react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import Stats from '../(tabs)/stats'
import { PlayerSeasonStatsDocument, SeasonsDocument, TeamsDocument } from '~/generated/graphql'

const row = (player: string, over: Partial<Record<string, number | string>>) => ({
    __typename: 'PlayerSeasonStats',
    player,
    games: 3,
    team: { __typename: 'Team', id: 1, slug: 'ottawa-redblacks', abbreviation: 'OTT' },
    passAttempts: 0,
    completions: 0,
    passingYards: 0,
    passingTouchdowns: 0,
    interceptions: 0,
    rushAttempts: 0,
    rushingYards: 0,
    rushingTouchdowns: 0,
    targets: 0,
    receptions: 0,
    receivingYards: 0,
    receivingTouchdowns: 0,
    primaryAlignment: null,
    epa: 0,
    ...over,
})

const mocks = [
    { request: { query: TeamsDocument }, result: { data: { teams: [] } } },
    { request: { query: SeasonsDocument }, result: { data: { seasons: [2026, 2025] } } },
    {
        request: {
            query: PlayerSeasonStatsDocument,
            variables: { year: 2026, teamSlug: null },
        },
        result: {
            data: {
                playerSeasonStats: [
                    row('#12 D.Adams', {
                        passAttempts: 60,
                        completions: 40,
                        passingYards: 500,
                        epa: 9,
                    }),
                    row('#81 J.Hardy', {
                        targets: 10,
                        receptions: 7,
                        receivingYards: 120,
                        primaryAlignment: '1S',
                        epa: 4,
                    }),
                    row('#7 W.Powell', { rushAttempts: 20, rushingYards: 110, epa: 1 }),
                ],
            },
        },
    },
]

it('shows receiving leaders by default and switches category', async () => {
    await render(
        <MockedProvider mocks={mocks}>
            <Stats />
        </MockedProvider>,
    )
    expect(await screen.findByText('#81 J.Hardy (OTT)')).toBeTruthy()
    expect(screen.getByText('1S')).toBeTruthy()
    expect(screen.queryByText('#12 D.Adams (OTT)')).toBeNull()

    const tab = screen.getByLabelText('Passing leaders')
    await act(() => fireEvent.press(tab))
    expect(screen.getByText('#12 D.Adams (OTT)')).toBeTruthy()
    expect(screen.getByText('40/60')).toBeTruthy()
    expect(screen.queryByText('#81 J.Hardy (OTT)')).toBeNull()
})

// SEASON goes from running to skipped when the seasons list empties (as it can
// while the store resets on login/logout). skipToken keeps a query's last
// result, so the screen must not keep showing the old season's leaders.
it('drops the previous season leaders when the season becomes unknown', async () => {
    const cache = new InMemoryCache()
    await render(
        <MockedProvider mocks={mocks} cache={cache}>
            <Stats />
        </MockedProvider>,
    )
    expect(await screen.findByText('#81 J.Hardy (OTT)')).toBeTruthy()

    await act(() => cache.writeQuery({ query: SeasonsDocument, data: { seasons: [] } }))
    expect(await screen.findByText('— season · Receiving leaders')).toBeTruthy()
    expect(screen.queryByText('#81 J.Hardy (OTT)')).toBeNull()
})

// One section with no rows still counts as list items (the section header and
// footer), so SectionList would never render ListEmptyComponent.
const statsMock = (result: object) => ({
    request: { query: PlayerSeasonStatsDocument, variables: { year: 2026, teamSlug: null } },
    ...result,
})

it('shows loading, then the empty state', async () => {
    await render(
        <MockedProvider
            mocks={[
                ...mocks.slice(0, 2),
                statsMock({ result: { data: { playerSeasonStats: [] } } }),
            ]}
        >
            <Stats />
        </MockedProvider>,
    )
    expect(screen.getByLabelText('Loading')).toBeTruthy()
    expect(await screen.findByText('No parsed games this season.')).toBeTruthy()
})

it('shows the error state and retries', async () => {
    await render(
        <MockedProvider
            mocks={[...mocks.slice(0, 2), statsMock({ error: new Error('boom') }), mocks[2]]}
        >
            <Stats />
        </MockedProvider>,
    )
    expect(await screen.findByText('Could not load stats.')).toBeTruthy()
    await act(() => fireEvent.press(screen.getByLabelText('Retry')))
    expect(await screen.findByText('#81 J.Hardy (OTT)')).toBeTruthy()
})

it('shows a seasons error and retries the seasons', async () => {
    const bad = { request: { query: SeasonsDocument }, error: new Error('boom') }
    await render(
        <MockedProvider mocks={[mocks[0], bad, ...mocks.slice(1)]}>
            <Stats />
        </MockedProvider>,
    )
    expect(await screen.findByText('Could not load stats.')).toBeTruthy()
    await act(() => fireEvent.press(screen.getByLabelText('Retry')))
    expect(await screen.findByText('#81 J.Hardy (OTT)')).toBeTruthy()
})
