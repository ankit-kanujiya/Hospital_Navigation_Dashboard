function buildWalkablePaths(departments) {
    const horizontalY = new Set([5, 50, 95]);
    const verticalX = new Set([5, 50, 95]);
    const connectors = [];

    for (const department of departments) {
        const x = department.x;
        const y = department.y;
        if (Math.abs(x - 50) <= Math.abs(y - 50)) {
            verticalX.add(50);
            horizontalY.add(y);
            connectors.push({
                name: `Department ${department.id} access`,
                type: 'department-connector',
                points: [[x, y], [50, y]],
                wheelchairAccessible: true
            });
        } else {
            horizontalY.add(50);
            verticalX.add(x);
            connectors.push({
                name: `Department ${department.id} access`,
                type: 'department-connector',
                points: [[x, y], [x, 50]],
                wheelchairAccessible: true
            });
        }
    }

    const horizontalNodes = [...verticalX].sort((a, b) => a - b).map((x) => [x, 50]);
    const verticalNodes = [...horizontalY].sort((a, b) => a - b).map((y) => [50, y]);

    return [
        { name: 'East-west corridor', type: 'corridor', points: horizontalNodes, wheelchairAccessible: true },
        { name: 'North-south corridor', type: 'corridor', points: verticalNodes, wheelchairAccessible: true },
        ...connectors
    ];
}

module.exports = { buildWalkablePaths };
