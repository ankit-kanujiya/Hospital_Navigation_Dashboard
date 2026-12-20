const bcrypt = require('bcryptjs');
const Department = require('./models/Department');
const Floor = require('./models/Floor');
const Lift = require('./models/Lift');
const Feedback = require('./models/Feedback');
const Rating = require('./models/Rating');
const User = require('./models/User');
const { buildWalkablePaths } = require('./services/mapService');

const departments = [
    { id: 1, name: 'Main Entrance & Reception', category: 'Services', floor: 0, wing: 'A', room: 'G-01', x: 50, y: 92, phone: '0522-400-1000', hours: '24 hours', isOpen24Hours: true, description: 'Registration, enquiries and wheelchair help.' },
    { id: 2, name: 'Emergency', category: 'Emergency', floor: 0, wing: 'A', room: 'G-02', x: 12, y: 80, phone: '0522-400-1099', hours: '24 hours', isOpen24Hours: true, description: 'Trauma and emergency care. Ambulance bay is outside.' },
    { id: 3, name: 'Pharmacy', category: 'Services', floor: 0, wing: 'B', room: 'G-10', x: 85, y: 75, phone: '0522-400-1010', hours: '24 hours', isOpen24Hours: true, description: 'Prescription medicines and surgical supplies.' },
    { id: 4, name: 'Blood Bank', category: 'Diagnostics', floor: 0, wing: 'B', room: 'G-12', x: 85, y: 50, phone: '0522-400-1012', hours: '8 am - 8 pm', description: 'Blood donation and issue counter.' },
    { id: 5, name: 'Pathology Lab', category: 'Diagnostics', floor: 0, wing: 'B', room: 'G-14', x: 85, y: 28, phone: '0522-400-1014', hours: '7 am - 9 pm', description: 'Blood, urine and tissue tests. Report collection window.' },
    { id: 6, name: 'Radiology & X-Ray', category: 'Diagnostics', floor: 0, wing: 'C', room: 'G-20', x: 15, y: 25, phone: '0522-400-1020', hours: '8 am - 10 pm', description: 'X-ray, ultrasound, CT and MRI.' },
    { id: 7, name: 'Cafeteria', category: 'Facilities', floor: 0, wing: 'C', room: 'G-24', x: 50, y: 12, phone: '0522-400-1024', hours: '7 am - 10 pm', description: 'Meals, tea and snacks for patients and visitors.' },
    { id: 8, name: 'OPD - General Medicine', category: 'Outpatient', floor: 1, wing: 'A', room: '1-01', x: 20, y: 70, phone: '0522-400-2001', hours: '9 am - 4 pm', description: 'General physician consultations.' },
    { id: 9, name: 'OPD - Pediatrics', category: 'Outpatient', floor: 1, wing: 'A', room: '1-05', x: 20, y: 25, phone: '0522-400-2005', hours: '9 am - 4 pm', description: 'Child health and vaccination.' },
    { id: 10, name: 'Cardiology', category: 'Specialty', floor: 1, wing: 'B', room: '1-12', x: 80, y: 70, phone: '0522-400-2012', hours: '9 am - 3 pm', description: 'Heart clinic, ECG and echo.' },
    { id: 11, name: 'Orthopedics', category: 'Specialty', floor: 1, wing: 'B', room: '1-16', x: 80, y: 25, phone: '0522-400-2016', hours: '9 am - 3 pm', description: 'Bone, joint and fracture clinic.' },
    { id: 12, name: 'Maternity Ward', category: 'Inpatient', floor: 2, wing: 'A', room: '2-03', x: 25, y: 50, phone: '0522-400-3003', hours: 'Visiting 4 - 6 pm', description: 'Antenatal, labour and postnatal care.' },
    { id: 13, name: 'Surgical Ward', category: 'Inpatient', floor: 2, wing: 'B', room: '2-11', x: 75, y: 50, phone: '0522-400-3011', hours: 'Visiting 4 - 6 pm', description: 'Pre and post surgery recovery.' },
    { id: 14, name: 'Operation Theatres', category: 'Critical', floor: 2, wing: 'C', room: '2-20', x: 50, y: 15, phone: '0522-400-3020', hours: 'Restricted', description: 'Authorised staff only. Families wait in the lounge outside.' },
    { id: 15, name: 'ICU', category: 'Critical', floor: 3, wing: 'A', room: '3-02', x: 30, y: 50, phone: '0522-400-4002', hours: 'Visiting 5 - 6 pm', description: 'Intensive care. Two visitors at a time.' },
    { id: 16, name: 'NICU', category: 'Critical', floor: 3, wing: 'B', room: '3-08', x: 70, y: 50, phone: '0522-400-4008', hours: 'Visiting 5 - 6 pm', description: 'Newborn intensive care.' }
];

const lifts = [0, 1, 2, 3].map((floor) => ({
    name: 'Central Lift',
    floor,
    x: 50,
    y: 50
}));

async function seedDatabase() {
    if (await Department.countDocuments() === 0) {
        await Department.insertMany(departments);
        console.log(`Seeded ${departments.length} hospital departments.`);
    }

    await Department.updateMany(
        { status: { $exists: false } },
        { $set: { status: 'active' } }
    );
    await Department.updateMany(
        { isOpen24Hours: { $exists: false }, hours: '24 hours' },
        { $set: { isOpen24Hours: true } }
    );
    await Department.updateMany(
        { isOpen24Hours: { $exists: false } },
        { $set: { isOpen24Hours: false } }
    );

    if (await Lift.countDocuments() === 0) {
        await Lift.insertMany(lifts);
        console.log(`Seeded ${lifts.length} lifts.`);
    }

    if (await Floor.countDocuments() === 0) {
        const [departmentRows, liftRows] = await Promise.all([
            Department.find().select('id floor x y name category').lean(),
            Lift.find().select('name floor x y').lean()
        ]);
        const floorNumbers = [...new Set(departmentRows.map((department) => department.floor))].sort((a, b) => a - b);
        const floorRecords = floorNumbers.map((floorNumber) => ({
            floorNumber,
            name: floorNumber === 0 ? 'Ground floor' : `Floor ${floorNumber}`,
            departmentIds: departmentRows.filter((department) => department.floor === floorNumber).map((department) => department.id),
            liftLocations: liftRows
                .filter((lift) => lift.floor === floorNumber)
                .map(({ name, x, y }) => ({ name, x, y })),
            staircaseLocations: [],
            entranceLocations: departmentRows
                .filter((department) => department.floor === floorNumber && /entrance/i.test(department.name))
                .map(({ name, x, y }) => ({ name: 'Main entrance', x, y })),
            exitLocations: [],
            emergencyLocations: departmentRows
                .filter((department) => department.floor === floorNumber && department.category === 'Emergency')
                .map(({ name, x, y }) => ({ name, x, y })),
            walkablePaths: buildWalkablePaths(departmentRows.filter((department) => department.floor === floorNumber)),
            mapInfo: { width: 100, height: 100, corridor: [44, 44, 12, 12] }
        }));
        await Floor.insertMany(floorRecords);
        console.log(`Seeded ${floorRecords.length} floor maps.`);
    }

    const floorsWithoutPaths = await Floor.find({
        $or: [{ walkablePaths: { $exists: false } }, { walkablePaths: { $size: 0 } }]
    }).select('floorNumber').lean();
    for (const floor of floorsWithoutPaths) {
        const [departmentRows, liftRows] = await Promise.all([
            Department.find({ floor: floor.floorNumber }).select('id x y name category').lean(),
            Lift.find({ floor: floor.floorNumber }).select('name x y').lean()
        ]);
        await Floor.updateOne(
            { floorNumber: floor.floorNumber },
            {
                $set: {
                    departmentIds: departmentRows.map((department) => department.id),
                    liftLocations: liftRows.map(({ name, x, y }) => ({ name, x, y })),
                    entranceLocations: departmentRows
                        .filter((department) => /entrance/i.test(department.name))
                        .map(({ name, x, y }) => ({ name: 'Main entrance', x, y })),
                    emergencyLocations: departmentRows
                        .filter((department) => department.category === 'Emergency')
                        .map(({ name, x, y }) => ({ name, x, y })),
                    walkablePaths: buildWalkablePaths(departmentRows)
                }
            }
        );
    }

    const legacyFeedback = await Feedback.find().lean();
    for (const review of legacyFeedback) {
        await Rating.collection.updateOne(
            { _id: review._id },
            {
                $setOnInsert: {
                    departmentId: review.departmentId,
                    departmentName: review.departmentName,
                    reviewerName: review.name || 'Visitor',
                    rating: Math.min(10, review.rating * 2),
                    review: review.message || '',
                    createdAt: review.createdAt || new Date(),
                    updatedAt: review.updatedAt || review.createdAt || new Date()
                }
            },
            { upsert: true }
        );
    }

    if (process.env.ADMIN_EMAIL || process.env.ADMIN_PASSWORD) {
        const email = process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.trim().toLowerCase();
        const password = process.env.ADMIN_PASSWORD;
        if (!email || !password || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,128}$/.test(password)) {
            throw new Error('Set both ADMIN_EMAIL and an ADMIN_PASSWORD of 10–128 characters with uppercase, lowercase, a number, and a symbol.');
        }

        const existingAdmin = await User.findOne({ email }).select('role').lean();
        if (existingAdmin && existingAdmin.role !== 'admin') {
            throw new Error('ADMIN_EMAIL already belongs to a non-admin account.');
        }
        if (!existingAdmin) {
            await User.create({
                name: 'Hospital Administrator',
                email,
                passwordHash: await bcrypt.hash(password, 12),
                role: 'admin'
            });
            console.log('Initial administrator account created from environment settings.');
        }
    }
}

module.exports = seedDatabase;
