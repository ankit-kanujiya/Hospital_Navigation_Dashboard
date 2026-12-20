const METRES_PER_UNIT = 0.7;
const WALK_METRES_PER_MINUTE = 70;

const pointKey = ([x, y]) => `${Number(x)},${Number(y)}`;

class MinHeap {
    constructor() {
        this.items = [];
    }

    push(item) {
        this.items.push(item);
        let index = this.items.length - 1;
        while (index > 0) {
            const parent = Math.floor((index - 1) / 2);
            if (this.items[parent][0] <= item[0]) break;
            this.items[index] = this.items[parent];
            index = parent;
        }
        this.items[index] = item;
    }

    pop() {
        if (this.items.length === 0) return null;
        const first = this.items[0];
        const last = this.items.pop();
        if (this.items.length > 0) {
            let index = 0;
            while (true) {
                const left = index * 2 + 1;
                const right = left + 1;
                if (left >= this.items.length) break;
                const child = right < this.items.length && this.items[right][0] < this.items[left][0] ? right : left;
                if (this.items[child][0] >= last[0]) break;
                this.items[index] = this.items[child];
                index = child;
            }
            this.items[index] = last;
        }
        return first;
    }
}

function buildGraph(paths, wheelchairAccessible) {
    const graph = new Map();
    const addEdge = (from, to, distance) => {
        if (!graph.has(from)) graph.set(from, new Map());
        const neighbors = graph.get(from);
        if (!neighbors.has(to) || neighbors.get(to).distance > distance) {
            neighbors.set(to, { distance, to });
        }
    };

    for (const path of paths || []) {
        if (wheelchairAccessible && !path.wheelchairAccessible) continue;
        for (let index = 1; index < path.points.length; index += 1) {
            const from = path.points[index - 1];
            const to = path.points[index];
            const fromKey = pointKey(from);
            const toKey = pointKey(to);
            const distance = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);
            addEdge(fromKey, toKey, distance);
            addEdge(toKey, fromKey, distance);
        }
    }

    return graph;
}

function shortestPath(start, end, paths, wheelchairAccessible) {
    const startKey = pointKey(start);
    const endKey = pointKey(end);
    const graph = buildGraph(paths, wheelchairAccessible);
    if (!graph.has(startKey) || !graph.has(endKey)) {
        const error = new Error('No walkable path connects these locations on this floor.');
        error.status = 422;
        throw error;
    }

    const distances = new Map([[startKey, 0]]);
    const previous = new Map();
    const pending = new MinHeap();
    pending.push([0, startKey]);

    while (true) {
        const item = pending.pop();
        if (!item) break;
        const [distance, current] = item;
        if (distance !== distances.get(current)) continue;
        if (current === endKey) break;

        for (const edge of graph.get(current).values()) {
            const candidate = distance + edge.distance;
            if (candidate < (distances.get(edge.to) ?? Infinity)) {
                distances.set(edge.to, candidate);
                previous.set(edge.to, current);
                pending.push([candidate, edge.to]);
            }
        }
    }

    if (!distances.has(endKey)) {
        const error = new Error('No accessible walkable path connects these locations.');
        error.status = 422;
        throw error;
    }

    const points = [];
    let current = endKey;
    while (current !== undefined) {
        points.push(current.split(',').map(Number));
        if (current === startKey) break;
        current = previous.get(current);
    }
    points.reverse();
    return { points, distance: distances.get(endKey) };
}

function directionFor([x1, y1], [x2, y2]) {
    if (x2 > x1) return 'east';
    if (x2 < x1) return 'west';
    if (y2 > y1) return 'south';
    return 'north';
}

function createWalkingInstructions(points, floor) {
    const instructions = [];
    let direction = null;
    let units = 0;

    const saveInstruction = () => {
        if (!direction || units === 0) return;
        const metres = Math.max(1, Math.round(units * METRES_PER_UNIT));
        instructions.push({
            floor,
            text: `Walk ${direction} for about ${metres} m.`
        });
    };

    for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1];
        const to = points[index];
        const edgeDirection = directionFor(from, to);
        const edgeUnits = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);
        if (direction && direction !== edgeDirection) saveInstruction();
        if (direction !== edgeDirection) units = 0;
        direction = edgeDirection;
        units += edgeUnits;
    }
    saveInstruction();
    return instructions;
}

function buildRoute(from, to, floorOf, options = {}) {
    const wheelchairAccessible = options.wheelchairAccessible === true;
    const fromFloor = floorOf(from.floor);
    const toFloor = floorOf(to.floor);
    if (!fromFloor || !toFloor) {
        const error = new Error('Floor map data is missing for the selected department.');
        error.status = 422;
        throw error;
    }

    const segments = [];
    const steps = [];
    let walkingUnits = 0;

    if (from.floor === to.floor) {
        const route = shortestPath([from.x, from.y], [to.x, to.y], fromFloor.walkablePaths, wheelchairAccessible);
        segments.push({ floor: from.floor, points: route.points });
        steps.push(...createWalkingInstructions(route.points, from.floor));
        walkingUnits += route.distance;
    } else {
        const sharedLiftNames = new Set(toFloor.liftLocations.map((lift) => lift.name));
        const liftOptions = fromFloor.liftLocations.filter((lift) => sharedLiftNames.has(lift.name));
        if (liftOptions.length === 0) {
            const error = new Error('There is no lift connecting the selected floors.');
            error.status = 422;
            throw error;
        }

        const candidates = liftOptions.map((liftFrom) => {
            const liftTo = toFloor.liftLocations.find((lift) => lift.name === liftFrom.name);
            const first = shortestPath([from.x, from.y], [liftFrom.x, liftFrom.y], fromFloor.walkablePaths, wheelchairAccessible);
            const second = shortestPath([liftTo.x, liftTo.y], [to.x, to.y], toFloor.walkablePaths, wheelchairAccessible);
            return { liftFrom, liftTo, first, second, distance: first.distance + second.distance };
        }).sort((left, right) => left.distance - right.distance);

        const { liftFrom, first, second } = candidates[0];
        const floorDifference = Math.abs(to.floor - from.floor);
        segments.push({ floor: from.floor, points: first.points });
        steps.push(...createWalkingInstructions(first.points, from.floor));
        steps.push({
            floor: from.floor,
            text: `Take the ${liftFrom.name} ${to.floor > from.floor ? 'up' : 'down'} ${floorDifference} floor${floorDifference === 1 ? '' : 's'} to ${to.floor === 0 ? 'Ground floor' : `Floor ${to.floor}`}.`
        });
        segments.push({ floor: to.floor, points: second.points });
        steps.push(...createWalkingInstructions(second.points, to.floor));
        walkingUnits += first.distance + second.distance;
    }

    steps.push({ floor: to.floor, text: `You have arrived at ${to.name}${to.room ? ` (room ${to.room})` : ''}, Wing ${to.wing}.` });
    const distance = Math.round(walkingUnits * METRES_PER_UNIT);
    const liftMinutes = from.floor === to.floor ? 0 : 1;

    return {
        segments,
        steps,
        distance,
        minutes: Math.max(1, Math.ceil(distance / WALK_METRES_PER_MINUTE) + liftMinutes)
    };
}

module.exports = { buildRoute };
